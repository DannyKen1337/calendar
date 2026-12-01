// Admin műveletek – Napi telítettség és asztalfoglalás: férőhely, foglalási kérés döntése, kézi helyfoglalás.
// (app/api/actions/route.js hívja; a ctx a route közös adatai. Ha nem ismeri a műveletet: null.)
import { NextResponse } from 'next/server';
import { logSystemError } from '@/lib/systemLog';
import { verifyOwner } from '@/lib/auth';
import { canManageStore, hasFeature, STORE_NAMES } from '@/lib/permissions';
import { DECISIONS, tableBookingWhen } from '@/lib/tableBookings';
import { normalizeOccupancy, sanitizeBooking, STORE_IDS } from '@/lib/occupancy';
import { isMailConfigured, sendMail, appUrl } from '@/lib/mailer';
import { sanitizeArrival, arrivalMail } from '@/lib/arrivalMail';
import { defaultDecisionMail } from '@/lib/tableBookingMail';
import { budapestDateTime } from '@/lib/eventDates';
import { addLog } from '../common';

export async function handle({ request, actionType, payload, session, db, getQuery }) {
  // --- NAPI TELÍTETTSÉG (lib/occupancy.js) ---
  // A modul be- és kikapcsolása, a nyilvános megjelenítés és a boltok napi férőhelye: csak a tulajdonos
  if (actionType === 'SET_OCCUPANCY') {
    const ownerSession = await verifyOwner();
    if (!ownerSession) return NextResponse.json({ error: 'Csak a tulajdonos állíthatja.' }, { status: 403 });
    const settings = await db.collection('settings').findOne({ _id: 'global_settings' });
    const current = normalizeOccupancy(settings?.occupancy);
    const next = { ...current, capacity: { ...current.capacity } };
    if (typeof payload.enabled === 'boolean') next.enabled = payload.enabled;
    if (typeof payload.public === 'boolean') next.public = payload.public;
    if (payload.capacity && typeof payload.capacity === 'object') {
      for (const id of STORE_IDS) {
        if (!(id in payload.capacity)) continue;
        const v = payload.capacity[id];
        if (v === null || v === '') { next.capacity[id] = null; continue; }
        const n = Number(v);
        if (!Number.isInteger(n) || n < 1 || n > 1000) return NextResponse.json({ error: 'A férőhely 1 és 1000 fő között legyen.' }, { status: 400 });
        next.capacity[id] = n;
      }
    }
    if (!next.enabled) next.public = false;
    await db.collection('settings').updateOne({ _id: 'global_settings' }, { $set: { occupancy: next } }, { upsert: true });
    const caps = STORE_IDS.map(id => `${STORE_NAMES[id]}: ${next.capacity[id] ?? '—'}`).join(', ');
    await addLog(db, session.username, 'TELÍTETTSÉG', `Modul: ${next.enabled ? 'BE' : 'KI'}${next.public ? ' (nyilvános is)' : ''} · férőhely: ${caps}`);
    return NextResponse.json({ success: true, occupancy: next });
  }
  // Kézi helyfoglalás felvétele / módosítása / törlése: a tulajdonos mindig; a szervező bekapcsolt modulnál, a saját boltjaiban
  // Asztalfoglalási kérés elfogadása, elutasítása vagy az elfogadott lemondása (lib/tableBookings.js)
  if (actionType === 'TABLE_BOOKING_DECIDE') {
    if (!hasFeature(session, 'tableBookings')) return NextResponse.json({ error: 'Nincs jogosultságod az asztalfoglalásokhoz. A tulajdonos adhat hozzáférést.' }, { status: 403 });
    const step = Object.hasOwn(DECISIONS, String(payload.decision)) ? DECISIONS[payload.decision] : null;
    if (!step) return NextResponse.json({ error: 'Ismeretlen művelet.' }, { status: 400 });
    const tableRequest = payload.id ? await db.collection('table_bookings').findOne(getQuery(payload.id)) : null;
    if (!tableRequest) return NextResponse.json({ error: 'Ez a foglalás már nem létezik.' }, { status: 404 });
    if (!canManageStore(session, tableRequest.store)) return NextResponse.json({ error: 'Ennek a boltnak a foglalásait nem kezelheted.' }, { status: 403 });

    // a döntésről szóló levél: a szervező az adminban szerkesztheti (tárgy, szöveg); ha nem küldi, az alapszöveg megy
    // (lib/tableBookingMail.js; aláírás: lib/mailSignature.js)
    const signer = session.displayName || session.username;
    let decisionMail = null;
    if (payload.mail) {
      const checked = sanitizeArrival(payload.mail);
      if (checked.error) return NextResponse.json({ error: checked.error }, { status: 400 });
      decisionMail = { subject: checked.subject, body: checked.body.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '') };
    }
    let storeBooking = null;
    if (payload.decision === 'accept') {
      if (tableRequest.date < budapestDateTime(Date.now()).slice(0, 10)) return NextResponse.json({ error: 'Ez az időpont már elmúlt.' }, { status: 400 });
      const checked = sanitizeBooking({ store: tableRequest.store, date: tableRequest.date, from: tableRequest.from, to: tableRequest.to, seats: payload.seats, label: `Asztal: ${tableRequest.name}` });
      if (checked.error) return NextResponse.json({ error: checked.error }, { status: 400 });
      storeBooking = checked.booking;
    }

    // Csak az a döntés él, amelyik még a várt állapotban találja (két szervező egyszerre, dupla kattintás)
    const updated = await db.collection('table_bookings').findOneAndUpdate(
      { _id: tableRequest._id, status: step.from },
      { $set: { status: step.to, decidedBy: session.username, decidedAt: new Date(), ...(storeBooking ? { seats: storeBooking.seats } : {}) } },
    );
    if (!updated) return NextResponse.json({ error: 'Ezt a kérést közben már kezelte valaki. Frissítsd az oldalt.' }, { status: 409 });

    if (storeBooking) await db.collection('store_bookings').insertOne({ ...storeBooking, tableBookingId: String(tableRequest._id), createdBy: session.username, createdAt: new Date() });
    if (payload.decision === 'cancel') await db.collection('store_bookings').deleteMany({ tableBookingId: String(tableRequest._id) });
    const labels = { accept: 'Elfogadva', reject: 'Elutasítva', cancel: 'Lemondva' };
    await addLog(db, session.username, 'ASZTALFOGLALÁS', `${labels[payload.decision]}: ${tableRequest.name} (${STORE_NAMES[tableRequest.store]}, ${tableBookingWhen(tableRequest)})${decisionMail ? ', saját levéllel' : ''}`);

    let mailSent = false;
    if (isMailConfigured()) {
      const mail = decisionMail || defaultDecisionMail(payload.decision, tableRequest, { seats: storeBooking?.seats, signer, base: appUrl(request) });
      try {
        await sendMail({ to: tableRequest.email, ...arrivalMail(mail, {}), fromName: `${signer} – Tavern` });
        mailSent = true;
        await db.collection('table_bookings').updateOne({ _id: tableRequest._id }, { $set: { decisionMail: { ...mail, by: signer, at: new Date() } } });
      } catch (mailErr) {
        console.error('table booking decision mail error:', mailErr);
        await logSystemError('table booking decision mail', mailErr);
      }
    }
    return NextResponse.json({ success: true, mailSent });
  }
  if (actionType === 'SAVE_BOOKING' || actionType === 'DELETE_BOOKING') {
    const settings = await db.collection('settings').findOne({ _id: 'global_settings' });
    const enabled = normalizeOccupancy(settings?.occupancy).enabled;
    const canUse = (store) => session.role === 'owner' || (enabled && canManageStore(session, store));
    const existing = payload.id ? await db.collection('store_bookings').findOne(getQuery(payload.id)) : null;
    if (payload.id && !existing) return NextResponse.json({ error: 'Ez a foglalás már nem létezik.' }, { status: 404 });
    if (existing && !canUse(existing.store)) return NextResponse.json({ error: 'Ennek a boltnak a foglalásait nem kezelheted.' }, { status: 403 });

    if (actionType === 'DELETE_BOOKING') {
      if (!existing) return NextResponse.json({ error: 'Hiányzó foglalás.' }, { status: 400 });
      await db.collection('store_bookings').deleteOne({ _id: existing._id });
      // Asztalfoglalásból jött: a kérés állapota is kövesse (lib/tableBookings.js)
      if (existing.tableBookingId) {
        await db.collection('table_bookings').updateOne({ ...getQuery(existing.tableBookingId), status: 'accepted' }, { $set: { status: 'cancelled', decidedBy: session.username, decidedAt: new Date() } });
      }
      await addLog(db, session.username, 'HELYFOGLALÁS', `Törölve: ${existing.label} (${STORE_NAMES[existing.store]}, ${existing.date} ${existing.from}–${existing.to}, ${existing.seats} hely)`);
      return NextResponse.json({ success: true });
    }

    const { booking, error } = sanitizeBooking(payload);
    if (error) return NextResponse.json({ error }, { status: 400 });
    if (!canUse(booking.store)) return NextResponse.json({ error: 'Ennek a boltnak a foglalásait nem kezelheted.' }, { status: 403 });
    if (existing) {
      await db.collection('store_bookings').updateOne({ _id: existing._id }, { $set: { ...booking, updatedBy: session.username, updatedAt: new Date() } });
      await addLog(db, session.username, 'HELYFOGLALÁS', `Módosítva: ${booking.label} (${STORE_NAMES[booking.store]}, ${booking.date} ${booking.from}–${booking.to}, ${booking.seats} hely)`);
      return NextResponse.json({ success: true, id: String(existing._id) });
    }
    const res = await db.collection('store_bookings').insertOne({ ...booking, createdBy: session.username, createdAt: new Date() });
    await addLog(db, session.username, 'HELYFOGLALÁS', `Új: ${booking.label} (${STORE_NAMES[booking.store]}, ${booking.date} ${booking.from}–${booking.to}, ${booking.seats} hely)`);
    return NextResponse.json({ success: true, id: String(res.insertedId) });
  }
  return null;
}
