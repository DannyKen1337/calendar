import { NextResponse } from 'next/server';
import { checkEmailDomain } from '@/lib/emailDomain';
import { logSystemError } from '@/lib/systemLog';
import { getTavernDb } from '@/lib/mongodb';
import { ObjectId } from 'mongodb';
import bcrypt from 'bcryptjs';
import { randomInt, randomBytes } from 'crypto';
import { verifyAdmin, verifyOwner, attachSession, bumpSessionVersion } from '@/lib/auth';
import { consumeRateLimit, isValidEmail } from '@/lib/rateLimit';
import { passwordProblem } from '@/lib/passwordPolicy';
import { canManageEvent, canManageStore, hasFeature, sanitizeCategories, sanitizeStores, sanitizeFeatures, FEATURES, STORE_NAMES } from '@/lib/permissions';
import { DECISIONS, tableBookingWhen } from '@/lib/tableBookings';
import { normalizeOccupancy, sanitizeBooking, STORE_IDS } from '@/lib/occupancy';
import { isMailConfigured, sendMail, appUrl, escapeHtml, mailLayout, mailButton } from '@/lib/mailer';
import { sanitizeArrival, arrivalMail } from '@/lib/arrivalMail';
import { defaultDecisionMail } from '@/lib/tableBookingMail';
import { runCleanup } from '@/lib/cleanup';
import { normalizeUsername } from '@/lib/attendance';
import { isValidChangelogId } from '@/lib/changelog';
import { sanitizeEventType, sanitizeReservedSeats, RESERVED_SEATS_MAX } from '@/lib/eventTypes';
import { normalizeEventDate, budapestDateTime } from '@/lib/eventDates';
import { SERIES_ID_RE, SERIES_FIELDS, seriesMembers } from '@/lib/series';
import { effectiveAccess, getGroupsMap, grantLevel1 } from '@/lib/userAccess';
import { syncRgnEvent } from '@/lib/rgnSync';
import { rgnEventId } from '@/lib/rgn';
import { refreshPublic, TAG } from '@/lib/publicCache';

const TEMP_PASSWORD_TTL_MS = 7 * 24 * 60 * 60 * 1000; // az ideiglenes jelszó 7 napig érvényes

const TOURNAMENT_EDIT_FIELDS = [
  'name', 'store', 'category', 'date', 'max_players', 'external_url',
  'description', 'imageUrl', 'isExternalEvent', 'color', 'isFeatured', 'isOpenAttendance', 'eventType', 'decklistEnabled', 'reservedSeats',
];

// Kötetlen létszámú esemény: nincs max. létszám, nincs jelentkezés, nincs külső jelentkezési link
function applyOpenAttendance(doc) {
  if (doc.isOpenAttendance === true) {
    doc.max_players = 0;
    doc.external_url = '';
    doc.isExternalEvent = false;
  }
  return doc;
}

// Csak http(s) link mentődhet el (pl. "javascript:" link ne futhasson le a látogatónál)
const safeUrl = (value) => {
  let s = String(value ?? '').trim();
  if (!s) return '';
  if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) s = `https://${s}`; // "www.pelda.hu" => "https://www.pelda.hu"
  try {
    const u = new URL(s);
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : '';
  } catch {
    return '';
  }
};

// A mezők típusa: a szöveg szöveg marad (legfeljebb a megadott hosszon), a szám szám, a pipa igaz/hamis.
// Hibás típusú mező (pl. objektum a név helyén) kimarad, így nem törheti el a naptár megjelenítését.
const TEXT_LIMITS = { name: 200, store: 60, category: 60, date: 40, description: 20000, external_url: 2000, imageUrl: 2000 };
const BOOL_FIELDS = ['isExternalEvent', 'isFeatured', 'isOpenAttendance'];
const SAFE_COLOR = /^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%]+\)|[a-z]{3,20})$/i;

function typedTournamentField(key, value) {
  if (key in TEXT_LIMITS) {
    if (value === null) return '';
    return typeof value === 'string' ? value.slice(0, TEXT_LIMITS[key]) : undefined;
  }
  if (BOOL_FIELDS.includes(key)) return value === true;
  if (key === 'max_players') {
    const n = Number(value);
    return Number.isFinite(n) ? Math.max(0, Math.min(10000, Math.round(n))) : undefined;
  }
  if (key === 'color') return value == null || value === '' ? '' : (typeof value === 'string' && SAFE_COLOR.test(value.trim()) ? value.trim() : undefined);
  return value; // eventType, decklistEnabled, reservedSeats: lent külön ellenőrizve
}

function pickTournamentFields(source) {
  const doc = {};
  for (const key of TOURNAMENT_EDIT_FIELDS) {
    if (source[key] === undefined) continue;
    const value = typedTournamentField(key, source[key]);
    if (value !== undefined) doc[key] = value;
  }
  if (doc.external_url !== undefined) doc.external_url = safeUrl(doc.external_url);
  if (doc.imageUrl !== undefined) doc.imageUrl = safeUrl(doc.imageUrl);
  if (doc.eventType !== undefined) doc.eventType = sanitizeEventType(doc.eventType);
  if (doc.decklistEnabled !== undefined) doc.decklistEnabled = doc.decklistEnabled === true;
  if (doc.reservedSeats !== undefined) doc.reservedSeats = sanitizeReservedSeats(doc.reservedSeats);
  return doc;
}

// Közösségi esemény (pl. Pokeween): kötelező a lefoglalt helyek száma, jelentkezés nincs rá (kötetlen létszám).
// Más típusnál a lefoglalt hely törlődik. merged: az esemény mentés utáni állapota; doc: amit mentünk. Hiba: szöveg, különben null.
const RESERVED_ERROR = `Közösségi eseménynél add meg, hány helyet foglal le (1–${RESERVED_SEATS_MAX}).`;
function applyCommunity(doc, merged) {
  if (merged.eventType === 'community') {
    if (!sanitizeReservedSeats(merged.reservedSeats)) return RESERVED_ERROR;
    doc.isOpenAttendance = true;
    applyOpenAttendance(doc);
  } else if (merged.reservedSeats != null) {
    doc.reservedSeats = null;
  }
  return null;
}

// Az eseményt tartó szervezők (felhasználó-azonosítók). Csak létező admin / tulajdonos maradhat benne,
// aki az esemény játékát és boltját kezelheti; a nem jogosultakat csendben kihagyjuk. Csak az adminok látják.
async function sanitizeHosts(db, value, evt) {
  if (!Array.isArray(value)) return [];
  const ids = [...new Set(value.map(String))].filter(id => ObjectId.isValid(id) && id.length === 24).slice(0, 20);
  if (ids.length === 0) return [];
  const users = await db.collection('users')
    .find({ _id: { $in: ids.map(id => new ObjectId(id)) }, role: { $in: ['admin', 'owner'] }, disabled: { $ne: true } }, { projection: { role: 1, allowedCategories: 1, allowedStores: 1, features: 1, groupIds: 1, accessMode: 1 } })
    .toArray();
  const groupsById = await getGroupsMap(db);
  const eligible = new Set(users.filter(u => canManageEvent({ role: u.role, ...effectiveAccess(u, groupsById) }, evt)).map(u => String(u._id)));
  return ids.filter(id => eligible.has(id));
}

const isActiveStatus = (status) => status === 'Aktív' || status === 'Active';

// Felszabadult helyekre a várólista legkorábbi jelentkezői lépnek elő (leiratkozás, jelentkező törlése, létszámemelés után).
// Előbb atomikusan foglal helyet az eseményen, csak utána állítja át a jelentkezést, így párhuzamos kérésnél sem lépi túl a max. létszámot.
// request: ha megvan, az előlépők e-mailt kapnak (2026-12-01: „Felkerültél”, a leiratkozó linkkel; sendPromotedMail)
async function promoteFromQueue(db, tournamentId, request = null) {
  const tournaments = db.collection('tournaments');
  const registrations = db.collection('registrations');
  const tId = String(tournamentId);
  let tQuery;
  try { tQuery = { $or: [{ id: tId }, { _id: new ObjectId(tId) }] }; } catch { tQuery = { id: tId }; }
  const promoted = [];

  for (let i = 0; i < 500; i++) {
    const next = await registrations.findOne({ tournamentId: tId, status: { $nin: ['Aktív', 'Active'] } }, { sort: { date: 1 } });
    if (!next) break;

    const seat = await tournaments.findOneAndUpdate(
      { $and: [tQuery, { isOpenAttendance: { $ne: true } }, { $expr: { $lt: ['$current_players', '$max_players'] } }] },
      [{ $set: { current_players: { $add: ['$current_players', 1] }, queue_count: { $max: [0, { $subtract: ['$queue_count', 1] }] } } }]
    );
    if (!seat) break; // nincs szabad hely

    const updated = await registrations.updateOne({ _id: next._id, status: next.status }, { $set: { status: 'Aktív', promotedAt: new Date() } });
    if (updated.modifiedCount !== 1) {
      // Közben valaki más módosította ezt a jelentkezést (pl. leiratkozott): a lefoglalt helyet visszaadjuk
      await tournaments.updateOne(tQuery, [{ $set: { current_players: { $max: [0, { $subtract: ['$current_players', 1] }] }, queue_count: { $add: ['$queue_count', 1] } } }]);
      continue;
    }
    promoted.push(next.name);
    if (request && next.email && isMailConfigured()) await sendPromotedMail(request, db, seat, next);
  }
  return promoted;
}

// Az előlépő levele: felkerült a versenyre (az esemény adataival és linkjével), és ha mégsem jön, a leiratkozó link,
// hogy a helyét más kaphassa meg. Hiba esetén csak naplóz (az előléptetés attól még megtörtént).
async function sendPromotedMail(request, db, tournament, reg) {
  try {
    let token = reg.cancelToken;
    if (!token) {
      token = newCancelToken();
      await db.collection('registrations').updateOne({ _id: reg._id }, { $set: { cancelToken: token } });
    }
    const eventLink = `${appUrl(request)}/esemeny/${encodeURIComponent(String(tournament._id || tournament.id))}`;
    const html = mailLayout('Felkerültél a versenyre!', `
      <p>Kedves ${escapeHtml(reg.name || reg.username || '')}!</p>
      <p>Felszabadult egy hely, így a <b>várólistáról felkerültél</b> erre az eseményre:</p>
      <p style="font-size:18px;color:#E5B15D"><b>${escapeHtml(tournament.name)}</b><br><span style="color:#baaaac">${escapeHtml(formatHuDate(tournament.date))}</span></p>
      <p>Várunk szeretettel! Az esemény adatai: <a href="${escapeHtml(eventLink)}" style="color:#E5B15D">${escapeHtml(eventLink)}</a></p>
      <p>Ha mégsem tudsz jönni, kérlek, iratkozz le, hogy a helyedet más kaphassa meg:</p>
      ${mailButton(cancelLink(request, token), 'Leiratkozás')}
    `);
    await sendMail({ to: reg.email, subject: `Felkerültél: ${tournament.name}`, html });
    await db.collection('registrations').updateOne({ _id: reg._id }, { $set: { promotedMailAt: new Date() } });
  } catch (err) {
    console.error('promoted mail error:', err);
    await logSystemError('várólista: előlépő levele', err);
  }
}

async function addLog(db, adminName, action, details) {
  await db.collection('audit_logs').insertOne({
    adminName: adminName || 'Rendszer',
    action,
    details,
    date: new Date()
  });
}

// Jelentkezés törlése + számláló csökkentése + várólista előléptetés (leiratkozás és admin törlés közös része)
async function removeRegistration(db, reg, request = null) {
  const deleted = await db.collection('registrations').deleteOne({ _id: reg._id });
  if (deleted.deletedCount !== 1) return; // párhuzamos kérés már törölte
  const tId = String(reg.tournamentId);
  let tQuery;
  try { tQuery = { $or: [{ id: tId }, { _id: new ObjectId(tId) }] }; } catch { tQuery = { id: tId }; }
  const isActive = isActiveStatus(reg.status);
  const counterField = isActive ? 'current_players' : 'queue_count';
  await db.collection('tournaments').updateOne(
    { $and: [tQuery, { [counterField]: { $gt: 0 } }] },
    { $inc: { [counterField]: -1 } }
  );
  if (isActive) {
    const promoted = await promoteFromQueue(db, tId, request);
    if (promoted.length > 0) await addLog(db, 'Rendszer', 'VÁRÓLISTA', `Előléptetve (${reg.tournamentName}): ${promoted.join(', ')}`);
  }
}

const newCancelToken = () => randomBytes(24).toString('base64url');
const cancelLink = (request, token) => `${appUrl(request)}/leiratkozas?token=${encodeURIComponent(token)}`;

function formatHuDate(dateStr) {
  const m = String(dateStr || '').match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}:\d{2})/);
  return m ? `${m[1]}. ${m[2]}. ${m[3]}. ${m[4]}` : String(dateStr || '');
}

// Visszaigazolás jelentkezéskor: ha valaki más e-mail címével jelentkezett, a tulajdonos egy kattintással törölheti
async function sendJoinMail(request, { email, name, tournament, isQueue, token }) {
  const html = mailLayout('Jelentkezés visszaigazolása', `
    <p>Kedves ${escapeHtml(name)}!</p>
    <p>${isQueue ? '<b>Várólistára</b> kerültél' : 'Sikeresen <b>jelentkeztél</b>'} erre az eseményre:</p>
    <p style="font-size:18px;color:#E5B15D"><b>${escapeHtml(tournament.name)}</b><br><span style="color:#baaaac">${escapeHtml(formatHuDate(tournament.date))}</span></p>
    ${isQueue ? '<p>Ha felszabadul egy hely, automatikusan előlépsz – ezt a naptárban látod.</p>' : ''}
    <p>Ha mégsem tudsz jönni, vagy nem te jelentkeztél, itt leiratkozhatsz:</p>
    ${mailButton(cancelLink(request, token), 'Leiratkozás')}
  `);
  await sendMail({ to: email, subject: `Jelentkezés: ${tournament.name}`, html });
}

async function sendUnsubscribeMail(request, { email, reg, token }) {
  const html = mailLayout('Leiratkozás megerősítése', `
    <p>Leiratkozást kértek erről az e-mail címről a(z) <b>${escapeHtml(reg.tournamentName)}</b> eseményről.</p>
    <p>A leiratkozáshoz kattints az alábbi gombra. Ha nem te kérted, hagyd figyelmen kívül ezt a levelet – a jelentkezésed megmarad.</p>
    ${mailButton(cancelLink(request, token), 'Leiratkozás megerősítése')}
  `);
  await sendMail({ to: email, subject: `Leiratkozás megerősítése: ${reg.tournamentName}`, html });
}

async function handlePOST(request) {
  try {
    const body = await request.json();
    const { actionType, payload } = body;
    
    // 1. Publikus akciók (Jelentkezés, Leiratkozás) - Ezekhez nem kell belépni
    const isPublicAction = actionType === 'JOIN_TOURNAMENT' || actionType === 'UNSUBSCRIBE_BY_EMAIL' || actionType === 'UNSUBSCRIBE_BY_TOKEN';
    if (!payload || typeof payload !== 'object') {
      return NextResponse.json({ error: 'Hiányzó adatok.' }, { status: 400 });
    }
    
    // BIZTONSÁG: Ha nem publikus akció, akkor ellenőrizzük, hogy be van-e lépve az admin!
    let session = null;
    if (!isPublicAction) {
      session = await verifyAdmin();
      if (!session) {
        return NextResponse.json({ error: 'Nincs jogosultságod a művelethez!' }, { status: 401 });
      }
    }

    const db = await getTavernDb();

    const getQuery = (id) => {
      try { return { $or: [{ id: String(id) }, { _id: new ObjectId(id) }] }; }
      catch { return { id: String(id) }; }
    };

    const noPermission = () => NextResponse.json({ error: 'Ennek a játéknak vagy boltnak az eseményeit nem kezelheted.' }, { status: 403 });

    // --- ESEMÉNYEK ---
    if (actionType === 'ADD_TOURNAMENT') {
      const doc = applyOpenAttendance(pickTournamentFields(payload));
      if (!doc.name || !doc.category || !doc.date) {
        return NextResponse.json({ error: 'Hiányzó kötelező mezők (név, kategória, dátum).' }, { status: 400 });
      }
      const communityError = applyCommunity(doc, doc);
      if (communityError) return NextResponse.json({ error: communityError }, { status: 400 });
      // Az időpont mindig magyar helyi idő; a böngésző időzónája nem számít
      doc.date = normalizeEventDate(doc.date);
      if (!doc.date) return NextResponse.json({ error: 'Érvénytelen dátum vagy időpont.' }, { status: 400 });
      if (!canManageEvent(session, doc)) return noPermission();
      // A generátor egy generálás minden alkalmának közös sorozat-azonosítót ad (a tömeges szerkesztéshez)
      if (typeof payload.seriesId === 'string' && SERIES_ID_RE.test(payload.seriesId)) doc.seriesId = payload.seriesId;
      const result = await db.collection('tournaments').insertOne({
        ...doc,
        hosts: await sanitizeHosts(db, payload.hosts, doc),
        current_players: 0,
        queue_count: 0,
        is_open: true,
        created_at: new Date(),
      });
      await addLog(db, session.username, 'ÚJ ESEMÉNY', `Létrehozta: ${doc.name}`);
      return NextResponse.json({ success: true, id: result.insertedId });
    }

    if (actionType === 'EDIT_TOURNAMENT') {
      const { id, ...rest } = payload;
      const existingEvent = await db.collection('tournaments').findOne(getQuery(id));
      if (!existingEvent) return NextResponse.json({ error: 'Esemény nem található.' }, { status: 404 });
      const updates = applyOpenAttendance(pickTournamentFields(rest));
      if (updates.date !== undefined) {
        updates.date = normalizeEventDate(updates.date);
        if (!updates.date) return NextResponse.json({ error: 'Érvénytelen dátum vagy időpont.' }, { status: 400 });
      }
      // A jelenlegi és (ha változik) az új játékhoz és bolthoz is jogosultság kell, így a szervező nem "viheti át" az eseményt
      // más játékba vagy olyan boltba, amelyet nem kezelhet
      const updatedEvent = { ...existingEvent, ...updates };
      if (!canManageEvent(session, existingEvent) || !canManageEvent(session, updatedEvent)) {
        return noPermission();
      }
      const communityError = applyCommunity(updates, updatedEvent);
      if (communityError) return NextResponse.json({ error: communityError }, { status: 400 });
      if (rest.hosts !== undefined) updates.hosts = await sanitizeHosts(db, rest.hosts, updatedEvent);
      // Ha a Riftbound link másik eseményre mutat (vagy megszűnt), a korábbi jelentkezőlista már nem érvényes
      const linkChanged = updates.external_url !== undefined && rgnEventId(updates.external_url) !== rgnEventId(existingEvent.external_url);
      await db.collection('tournaments').updateOne(getQuery(id), { $set: updates, ...(linkChanged ? { $unset: { rgn: '' } } : {}) });
      if (linkChanged) {
        await db.collection('external_registrations').deleteMany({ tournamentId: String(existingEvent._id || existingEvent.id) });
        await db.collection('external_registration_events').deleteMany({ tournamentId: String(existingEvent._id || existingEvent.id) });
      }
      await addLog(db, session.username, 'MÓDOSÍTÁS', `Szerkesztette: ${updates.name ?? payload.name ?? 'esemény'}`);
      // Ha nőtt a max. létszám, a várólistáról előlépnek a következők
      const promoted = await promoteFromQueue(db, id, request);
      if (promoted.length > 0) await addLog(db, 'Rendszer', 'VÁRÓLISTA', `Előléptetve (létszámváltozás): ${promoted.join(', ')}`);
      return NextResponse.json({ success: true });
    }

    // Ismétlődő esemény (sorozat) tömeges szerkesztése: a megadott alkalom utáni ('following') vagy az összes jövőbeli ('all')
    // alkalmon beállítja a módosított mezőket, és ha kell, az új kezdési időpontot (a nap és a külső link alkalmanként marad).
    // Magát a megadott alkalmat nem módosítja (azt a kliens a szokásos szerkesztéssel menti). Csak a kezelhető alkalmak változnak.
    if (actionType === 'EDIT_TOURNAMENT_SERIES' || actionType === 'DELETE_TOURNAMENT_SERIES') {
      const anchor = await db.collection('tournaments').findOne(getQuery(payload.id));
      if (!anchor) return NextResponse.json({ error: 'Esemény nem található.' }, { status: 404 });
      if (!canManageEvent(session, anchor)) return noPermission();
      const scope = payload.scope === 'all' ? 'all' : 'following';
      const today = budapestDateTime(Date.now()).slice(0, 10);
      const candidates = await db.collection('tournaments')
        .find(anchor.seriesId ? { seriesId: anchor.seriesId } : { name: anchor.name, category: anchor.category, date: { $gte: today } })
        .toArray();
      const members = seriesMembers(candidates, anchor, scope, today);
      const anchorId = String(anchor._id);
      const scopeText = scope === 'all' ? 'összes jövőbeli alkalom' : 'ettől az alkalomtól';

      if (actionType === 'DELETE_TOURNAMENT_SERIES') {
        let deleted = 0, skipped = 0;
        for (const m of members) {
          if (!canManageEvent(session, m)) { skipped++; continue; }
          const mid = String(m._id);
          await db.collection('tournaments').deleteOne({ _id: m._id });
          await db.collection('registrations').deleteMany({ tournamentId: { $in: [mid, m._id] } });
          await db.collection('external_registrations').deleteMany({ tournamentId: mid });
          await db.collection('external_registration_events').deleteMany({ tournamentId: mid });
          deleted++;
        }
        await addLog(db, session.username, 'SOROZAT TÖRLÉS', `${anchor.name}: ${deleted} alkalom törölve (${scopeText})${skipped ? `, ${skipped} kimaradt (nincs jogosultság)` : ''}`);
        return NextResponse.json({ success: true, deleted, skipped });
      }

      const raw = payload.changes && typeof payload.changes === 'object' ? payload.changes : {};
      const allowed = Object.fromEntries(Object.entries(raw).filter(([k]) => SERIES_FIELDS.includes(k)));
      const changes = pickTournamentFields(allowed);
      if ('isOpenAttendance' in allowed) changes.isOpenAttendance = allowed.isOpenAttendance === true;
      if ('isFeatured' in allowed) changes.isFeatured = allowed.isFeatured === true;
      if (changes.isOpenAttendance) applyOpenAttendance(changes);
      if (changes.max_players !== undefined) changes.max_players = Math.max(0, Math.min(10000, Number(changes.max_players) || 0));
      const time = typeof payload.time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(payload.time) ? payload.time : null;
      const hostsChanged = Array.isArray(allowed.hosts);
      if (!Object.keys(changes).length && !time && !hostsChanged) return NextResponse.json({ success: true, updated: 0, skipped: 0 });

      let updated = 0, skipped = 0;
      for (const m of members) {
        if (String(m._id) === anchorId) continue;
        const set = { ...changes, ...(time ? { date: `${String(m.date).slice(0, 10)}T${time}` } : {}) };
        const next = { ...m, ...set };
        if (!canManageEvent(session, m) || !canManageEvent(session, next)) { skipped++; continue; }
        if (hostsChanged) set.hosts = await sanitizeHosts(db, allowed.hosts, next);
        await db.collection('tournaments').updateOne({ _id: m._id }, { $set: set });
        const promoted = await promoteFromQueue(db, String(m._id), request);
        if (promoted.length > 0) await addLog(db, 'Rendszer', 'VÁRÓLISTA', `Előléptetve (létszámváltozás): ${promoted.join(', ')}`);
        updated++;
      }
      const labels = { name: 'név', category: 'játék', store: 'bolt', max_players: 'létszám', isOpenAttendance: 'kötetlen létszám', description: 'leírás', isFeatured: 'kiemelés', decklistEnabled: 'decklist', eventType: 'típus', hosts: 'szervezők', color: 'szín' };
      const what = [...Object.keys(allowed).map(k => labels[k] || k), ...(time ? [`időpont: ${time}`] : [])].join(', ');
      await addLog(db, session.username, 'SOROZAT MÓDOSÍTÁS', `${anchor.name}: további ${updated} alkalom (${scopeText}), módosítva: ${what}${skipped ? `; ${skipped} kimaradt (nincs jogosultság)` : ''}`);
      return NextResponse.json({ success: true, updated, skipped });
    }

    if (actionType === 'DELETE_TOURNAMENT') {
      const event = await db.collection('tournaments').findOne(getQuery(payload.tournamentId || payload.id));
      // nem létező eseménynél nem törlünk (különben a jelentkezések jogosultság-ellenőrzés nélkül törlődnének)
      if (!event) return NextResponse.json({ error: 'Az esemény nem található.' }, { status: 404 });
      if (!canManageEvent(session, event)) return noPermission();
      await db.collection('tournaments').deleteMany(getQuery(payload.tournamentId || payload.id));
      await db.collection('registrations').deleteMany({ tournamentId: String(payload.tournamentId || payload.id) });
      if (event) {
        await db.collection('external_registrations').deleteMany({ tournamentId: String(event._id || event.id) });
        await db.collection('external_registration_events').deleteMany({ tournamentId: String(event._id || event.id) });
      }
      if (event) await addLog(db, session.username, 'TÖRLÉS', `Törölte az eseményt: ${event.name}`);
      return NextResponse.json({ success: true });
    }

    if (actionType === 'TOGGLE_GATE') {
      const event = await db.collection('tournaments').findOne(getQuery(payload.tournamentId));
      if (!event) return NextResponse.json({ error: 'Esemény nem található.' }, { status: 404 });
      if (!canManageEvent(session, event)) return noPermission();
      await db.collection('tournaments').updateOne(getQuery(payload.tournamentId), { $set: { is_open: payload.newState === true } });
      await addLog(db, session.username, 'KAPU NYITÁS/ZÁRÁS', `${payload.newState ? 'Megnyitotta' : 'Lezárta'}: ${event?.name}`);
      return NextResponse.json({ success: true });
    }

    // Kézi takarítás (tulajdonos): ugyanaz, mint a heti (lib/cleanup.js), a mentéssel együtt (lib/backupStore.js)
    if (actionType === 'CLEANUP_OLD_EVENTS') {
      const ownerSession = await verifyOwner();
      if (!ownerSession) {
        return NextResponse.json({ error: 'Csak Admin2 futtathatja a takarítást!' }, { status: 403 });
      }
      try {
        const result = await runCleanup(db, { by: session.username });
        return NextResponse.json({ success: true, count: result.deletedCount, ...result });
      } catch (err) {
        await logSystemError('kézi takarítás', err);
        return NextResponse.json({ error: `A takarítás nem futott le, semmi nem törlődött: ${String(err?.message || 'ismeretlen hiba').slice(0, 200)}` }, { status: 502 });
      }
    }

    // --- PUBLIKUS AKCIÓK (JELENTKEZŐKNEK) ---
    if (actionType === 'JOIN_TOURNAMENT') {
      const { tournamentId, name, email } = payload;
      const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
      const displayName = typeof name === 'string' ? name.trim() : ''; // teljes név: csak a szervezők látják
      const username = normalizeUsername(payload.username);           // nyilvános felhasználónév

      if (!username) {
        return NextResponse.json({ error: 'A felhasználónév 2-24 karakter lehet (betű, szám, szóköz, pont, aláhúzás, kötőjel).', field: 'username' }, { status: 400 });
      }
      if (!displayName || displayName.length > 120) {
        return NextResponse.json({ error: 'Érvényes teljes nevet adj meg.', field: 'name' }, { status: 400 });
      }
      if (!isValidEmail(normalizedEmail)) {
        return NextResponse.json({ error: 'Érvényes e-mail címet adj meg.' }, { status: 400 });
      }

      // Kitalált e-mail címekkel való tömeges jelentkezés ellen IP-címenként is korlátozunk.
      // Bőkezű határ: egy bolt wifijéről egy versenyestén sokan jelentkezhetnek ugyanarról az IP-ről.
      const ip = (request.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'unknown';
      const allowed = await consumeRateLimit(db, `join-ip:${ip}`, 60, 60 * 60 * 1000)
        && await consumeRateLimit(db, `join:${normalizedEmail}`, 15, 60 * 60 * 1000);
      if (!allowed) {
        return NextResponse.json({ error: 'Túl sok jelentkezési kísérlet. Próbáld újra később.' }, { status: 429 });
      }
      // fogad-e levelet a cím (MX-rekord; elírásnál javaslat): a visszaigazolás így célba ér
      { const mail = await checkEmailDomain(normalizedEmail); if (!mail.ok) return NextResponse.json({ error: mail.error, field: 'email', ...(mail.suggestion && { suggestion: mail.suggestion }) }, { status: 400 }); }

      const isBanned = await db.collection('blacklist').findOne({ email: normalizedEmail });
      if (isBanned) {
        return NextResponse.json({ error: "Sajnáljuk, de erről az e-mail címről a jelentkezés letiltásra került a Tavern rendszerében." }, { status: 403 });
      }

      const tQuery = getQuery(tournamentId);
      const targetEvent = await db.collection('tournaments').findOne(tQuery);
      if (!targetEvent) return NextResponse.json({ error: "Esemény nem található" }, { status: 404 });
      if (targetEvent.isOpenAttendance) {
        return NextResponse.json({ error: "Ehhez az eseményhez nincs jelentkezés (kötetlen létszám)." }, { status: 400 });
      }
      const existing = await db.collection('registrations').findOne({ tournamentId: String(tournamentId), email: normalizedEmail });
      if (existing) return NextResponse.json({ error: "Már jelentkeztél erre az eseményre.", code: 'ALREADY_REGISTERED' }, { status: 400 });
      // Egy eseményen belül a felhasználónév egyedi (kis- és nagybetű, ékezet nem számít), hogy a listában ne legyen két egyforma név
      const nameTaken = await db.collection('registrations').findOne(
        { tournamentId: String(tournamentId), username },
        { collation: { locale: 'hu', strength: 1 } }
      );
      if (nameTaken) return NextResponse.json({ error: 'Ez a felhasználónév már foglalt ennél az eseménynél. Válassz másikat!', field: 'username' }, { status: 400 });

      const activeFilter = {
        $and: [tQuery, { is_open: true }, { $expr: { $lt: ['$current_players', '$max_players'] } }],
      };
      let isQueue = false;
      let tournament = await db.collection('tournaments').findOneAndUpdate(
        activeFilter,
        { $inc: { current_players: 1 } },
        { returnDocument: 'after' }
      );

      if (!tournament) {
        tournament = await db.collection('tournaments').findOneAndUpdate(
          { $and: [tQuery, { is_open: true }] },
          { $inc: { queue_count: 1 } },
          { returnDocument: 'after' }
        );
        if (!tournament) {
          const closed = await db.collection('tournaments').findOne(tQuery);
          if (!closed) return NextResponse.json({ error: "Esemény nem található" }, { status: 404 });
          return NextResponse.json({ error: "A jelentkezés lezárult" }, { status: 400 });
        }
        isQueue = true;
      }

      const counterField = isQueue ? 'queue_count' : 'current_players';
      const cancelToken = newCancelToken();
      try {
        await db.collection('registrations').insertOne({
          tournamentId: String(tournamentId),
          tournamentName: tournament.name,
          username,
          name: displayName,
          email: normalizedEmail,
          status: isQueue ? 'Várólista' : 'Aktív',
          date: new Date(),
          cancelToken,
        });
      } catch (insertErr) {
        await db.collection('tournaments').updateOne(tQuery, { $inc: { [counterField]: -1 } });
        if (insertErr?.code === 11000) {
          return NextResponse.json({ error: "Már jelentkeztél erre az eseményre.", code: 'ALREADY_REGISTERED' }, { status: 400 });
        }
        throw insertErr;
      }

      // A visszaigazoló levél hibája ne rontsa el a már sikeres jelentkezést
      let mailSent = false;
      if (isMailConfigured()) {
        try {
          await sendJoinMail(request, { email: normalizedEmail, name: displayName, tournament, isQueue, token: cancelToken });
          mailSent = true;
        } catch (mailErr) {
          console.error('join mail error:', mailErr);
          await logSystemError('join mail', mailErr);
        }
      }

      return NextResponse.json({ success: true, isQueue, mailSent, username });
    }

    if (actionType === 'UNSUBSCRIBE_BY_EMAIL') {
      const { tournamentId, email } = payload;
      const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
      if (!isValidEmail(normalizedEmail)) {
        return NextResponse.json({ error: 'Érvényes e-mail címet adj meg.' }, { status: 400 });
      }

      // E-mail küldésnél szigorúbb korlát, hogy ne lehessen valakinek a postafiókját telespammelni
      const ip = (request.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'unknown';
      const allowed = await consumeRateLimit(db, `unsub-ip:${ip}`, 30, 60 * 60 * 1000)
        && await consumeRateLimit(db, `unsub:${normalizedEmail}`, 5, 60 * 60 * 1000);
      if (!allowed) {
        return NextResponse.json({ error: 'Túl sok kísérlet. Próbáld újra később.' }, { status: 429 });
      }

      const reg = await db.collection('registrations').findOne({ tournamentId: String(tournamentId), email: normalizedEmail });

      if (isMailConfigured()) {
        // Megerősítő levél: csak az tud leiratkozni, aki hozzáfér a postafiókhoz.
        // A válasz mindig ugyanaz, így nem derül ki, hogy az adott cím jelentkezett-e.
        if (reg) {
          let token = reg.cancelToken;
          if (!token) {
            token = newCancelToken();
            await db.collection('registrations').updateOne({ _id: reg._id }, { $set: { cancelToken: token } });
          }
          try {
            await sendUnsubscribeMail(request, { email: normalizedEmail, reg, token });
          } catch (mailErr) {
            console.error('unsubscribe mail error:', mailErr);
            await logSystemError('unsubscribe mail', mailErr);
            return NextResponse.json({ error: 'A megerősítő e-mailt most nem sikerült elküldeni. Próbáld újra később.' }, { status: 502 });
          }
        }
        return NextResponse.json({ success: true, emailSent: true });
      }

      // E-mail szolgáltatás nélkül (még nincs beállítva): azonnali leiratkozás, megerősítés nélkül
      if (!reg) return NextResponse.json({ error: "Nincs jelentkezés erről az e-mail címről." }, { status: 404 });
      await removeRegistration(db, reg, request);
      return NextResponse.json({ success: true });
    }

    // Leiratkozás az e-mailben kapott linkkel (a /leiratkozas oldal megerősítő gombja hívja)
    if (actionType === 'UNSUBSCRIBE_BY_TOKEN') {
      const token = typeof payload.token === 'string' ? payload.token : '';
      if (token.length < 20 || token.length > 100) return NextResponse.json({ error: 'Érvénytelen link.' }, { status: 400 });
      const reg = await db.collection('registrations').findOne({ cancelToken: token });
      if (!reg) return NextResponse.json({ error: 'Ez a link már nem érvényes (lehet, hogy már leiratkoztál).' }, { status: 404 });
      await removeRegistration(db, reg, request);
      return NextResponse.json({ success: true, tournamentName: reg.tournamentName });
    }

    // --- JELENTKEZÉSEK KEZELÉSE (ADMIN) ---
    if (actionType === 'REMOVE_REGISTRATION') {
      const reg = await db.collection('registrations').findOne(getQuery(payload.registrationId));
      if (!reg) return NextResponse.json({ error: "Nem található" }, { status: 404 });
      const event = await db.collection('tournaments').findOne(getQuery(reg.tournamentId));
      // törölt esemény jelentkezőjét csak a tulajdonos törölheti (nincs esemény, amely alapján a jogot ellenőrizni lehetne)
      if (event ? !canManageEvent(session, event) : session.role !== 'owner') return noPermission();
      await removeRegistration(db, reg, request);
      await addLog(db, session.username, 'JELENTKEZŐ TÖRLÉSE', `Törölte ${reg.name} jelentkezését (${reg.tournamentName})`);
      return NextResponse.json({ success: true });
    }

    // --- VERSENYZŐ HOZZÁADÁSA AZ ADMIN ÁLTAL (pl. helyszíni vagy telefonos jelentkezés) ---
    // A lezárt jelentkezés nem akadály; az e-mail opcionális. Ha betelt: várólista, vagy kérésre létszámon felül aktív.
    if (actionType === 'ADMIN_ADD_REGISTRATION') {
      const tId = String(payload.tournamentId || '');
      const event = await db.collection('tournaments').findOne(getQuery(tId));
      if (!event) return NextResponse.json({ error: 'Esemény nem található.' }, { status: 404 });
      if (!canManageEvent(session, event)) return noPermission();
      if (event.isOpenAttendance || event.external_url) {
        return NextResponse.json({ error: 'Ehhez az eseményhez nincs jelentkezés (kötetlen létszám vagy külső jelentkezés).' }, { status: 400 });
      }

      const rawUsername = String(payload.username ?? '').trim();
      const username = rawUsername ? normalizeUsername(rawUsername) : null;
      const fullName = String(payload.name ?? '').trim().slice(0, 120);
      const email = String(payload.email ?? '').trim().toLowerCase();
      if (rawUsername && !username) {
        return NextResponse.json({ error: 'A felhasználónév 2-24 karakter lehet (betű, szám, szóköz, pont, aláhúzás, kötőjel).', field: 'username' }, { status: 400 });
      }
      if (!username && !fullName) return NextResponse.json({ error: 'Adj meg legalább felhasználónevet vagy teljes nevet.', field: 'username' }, { status: 400 });
      if (email && !isValidEmail(email)) return NextResponse.json({ error: 'Érvénytelen e-mail cím.', field: 'email' }, { status: 400 });
      if (email) { const mail = await checkEmailDomain(email); if (!mail.ok) return NextResponse.json({ error: mail.error, field: 'email', ...(mail.suggestion && { suggestion: mail.suggestion }) }, { status: 400 }); }

      if (email && await db.collection('registrations').findOne({ tournamentId: tId, email })) {
        return NextResponse.json({ error: 'Erről az e-mail címről már van jelentkezés erre az eseményre.', field: 'email' }, { status: 400 });
      }
      if (username && await db.collection('registrations').findOne({ tournamentId: tId, username }, { collation: { locale: 'hu', strength: 1 } })) {
        return NextResponse.json({ error: 'Ez a felhasználónév már foglalt ennél az eseménynél.', field: 'username' }, { status: 400 });
      }

      // Hely foglalása: szabad helyre aktív; ha betelt, várólista – vagy kérésre létszámon felül aktív
      let isQueue = false;
      const seat = await db.collection('tournaments').findOneAndUpdate(
        { $and: [getQuery(tId), { $expr: { $lt: ['$current_players', '$max_players'] } }] },
        { $inc: { current_players: 1 } }
      );
      if (!seat) {
        if (payload.overCapacity === true) await db.collection('tournaments').updateOne(getQuery(tId), { $inc: { current_players: 1 } });
        else { isQueue = true; await db.collection('tournaments').updateOne(getQuery(tId), { $inc: { queue_count: 1 } }); }
      }

      const now = new Date();
      const attended = payload.attended === true;
      const doc = {
        tournamentId: tId,
        tournamentName: event.name,
        ...(username && { username }),
        name: fullName || username,
        ...(email && { email, cancelToken: newCancelToken() }),
        status: isQueue ? 'Várólista' : 'Aktív',
        date: now,
        addedBy: session.username,
        ...(attended && { attended: true, attendanceAt: now }),
      };
      try {
        const inserted = await db.collection('registrations').insertOne(doc);
        if (attended) {
          await db.collection('attendance_history').updateOne(
            { registrationId: String(inserted.insertedId) },
            { $set: { email: email || null, name: doc.name, username: username || null, tournamentId: tId, tournamentName: event.name, category: event.category, store: event.store || 'debrecen', eventDate: event.date, attended: true, recordedAt: now, recordedBy: session.username } },
            { upsert: true }
          );
        }
      } catch (insertErr) {
        await db.collection('tournaments').updateOne(getQuery(tId), { $inc: { [isQueue ? 'queue_count' : 'current_players']: -1 } });
        if (insertErr?.code === 11000) return NextResponse.json({ error: 'Erről az e-mail címről már van jelentkezés erre az eseményre.', field: 'email' }, { status: 400 });
        throw insertErr;
      }

      await addLog(db, session.username, 'JELENTKEZŐ HOZZÁADÁSA', `Hozzáadta: ${username || fullName} (${event.name})${isQueue ? ' – várólistára' : ''}`);
      return NextResponse.json({ success: true, isQueue });
    }

    // --- CHECK-IN: megjelent / nem jelent meg / visszavonás (attended: true | false | null) ---
    // A jelentkezésen kívül külön előzménybe is mentjük, mert a régi jelentkezések a takarításkor törlődnek,
    // a megbízhatósági statisztika (pl. "10-ből 3-szor nem jött el") viszont 1 évig megmarad.
    if (actionType === 'SET_ATTENDANCE') {
      const attended = payload.attended === true ? true : payload.attended === false ? false : null;
      const reg = await db.collection('registrations').findOne(getQuery(payload.registrationId));
      if (!reg) return NextResponse.json({ error: 'Jelentkezés nem található.' }, { status: 404 });
      const event = await db.collection('tournaments').findOne(getQuery(reg.tournamentId));
      if (!event) return NextResponse.json({ error: 'Esemény nem található.' }, { status: 404 });
      if (!canManageEvent(session, event)) return noPermission();

      const regId = String(reg._id);
      if (attended === null) {
        await db.collection('registrations').updateOne({ _id: reg._id }, { $unset: { attended: '', attendanceAt: '' } });
        await db.collection('attendance_history').deleteOne({ registrationId: regId });
      } else {
        const now = new Date();
        await db.collection('registrations').updateOne({ _id: reg._id }, { $set: { attended, attendanceAt: now } });
        await db.collection('attendance_history').updateOne(
          { registrationId: regId },
          { $set: { email: reg.email, name: reg.name, username: reg.username, tournamentId: String(reg.tournamentId), tournamentName: event.name, category: event.category, store: event.store || 'debrecen', eventDate: event.date, attended, recordedAt: now, recordedBy: session.username } },
          { upsert: true }
        );
      }
      return NextResponse.json({ success: true });
    }

    // --- RIFTBOUND: jelentkezők azonnali frissítése a Riftbound oldalról ---
    if (actionType === 'RGN_SYNC') {
      const event = await db.collection('tournaments').findOne(getQuery(payload.tournamentId));
      if (!event) return NextResponse.json({ error: 'Esemény nem található.' }, { status: 404 });
      if (!canManageEvent(session, event)) return noPermission();
      if (!rgnEventId(event.external_url)) return NextResponse.json({ error: 'Ennek az eseménynek nincs Riftbound linkje.' }, { status: 400 });
      const result = await syncRgnEvent(db, event);
      if (!result.ok) return NextResponse.json({ error: `A frissítés nem sikerült: ${result.error}` }, { status: 502 });
      return NextResponse.json({ success: true, ...result });
    }

    // --- DECKLIST: leadta / nem adta le / visszavonás (decklist: true | false | null) ---
    if (actionType === 'SET_DECKLIST') {
      const decklist = payload.decklist === true ? true : payload.decklist === false ? false : null;
      const reg = await db.collection('registrations').findOne(getQuery(payload.registrationId));
      if (!reg) return NextResponse.json({ error: 'Jelentkezés nem található.' }, { status: 404 });
      const event = await db.collection('tournaments').findOne(getQuery(reg.tournamentId));
      if (!event) return NextResponse.json({ error: 'Esemény nem található.' }, { status: 404 });
      if (!canManageEvent(session, event)) return noPermission();

      await db.collection('registrations').updateOne(
        { _id: reg._id },
        decklist === null ? { $unset: { decklist: '', decklistAt: '' } } : { $set: { decklist, decklistAt: new Date() } }
      );
      return NextResponse.json({ success: true });
    }

    // --- ÚJDONSÁGOK ABLAK: a bejelentkezett admin megjelöli, hogy elolvasta (felhasználónként, minden eszközön érvényes) ---
    if (actionType === 'MARK_CHANGELOG_SEEN') {
      if (!isValidChangelogId(payload.id)) return NextResponse.json({ error: 'Ismeretlen verzió.' }, { status: 400 });
      await db.collection('users').updateOne({ _id: new ObjectId(String(session.id)) }, { $set: { lastSeenChangelog: payload.id } });
      return NextResponse.json({ success: true });
    }

    // --- SZERVEZŐK JÁTÉK-JOGOSULTSÁGA (OWNER ONLY) ---
    if (actionType === 'SET_ADMIN_CATEGORIES') {
      const ownerSession = await verifyOwner();
      if (!ownerSession) return NextResponse.json({ error: 'Csak a tulajdonos állíthat jogosultságot!' }, { status: 403 });
      const target = await db.collection('users').findOne(getQuery(payload.userId));
      if (!target) return NextResponse.json({ error: 'Felhasználó nem található.' }, { status: 404 });
      if (target.role === 'owner') return NextResponse.json({ error: 'Tulajdonosi fiók nem korlátozható.' }, { status: 403 });

      const categories = sanitizeCategories(payload.categories); // null = minden játék
      await db.collection('users').updateOne({ _id: target._id }, categories === null ? { $unset: { allowedCategories: '' } } : { $set: { allowedCategories: categories } });
      let featureText = '';
      // Kezelhető boltok (null = minden bolt)
      if (Object.hasOwn(payload, 'stores')) {
        const stores = sanitizeStores(payload.stores);
        await db.collection('users').updateOne({ _id: target._id }, stores === null ? { $unset: { allowedStores: '' } } : { $set: { allowedStores: stores } });
        featureText += `; boltok: ${stores === null ? 'minden bolt' : (stores.map(s => STORE_NAMES[s]).join(', ') || 'egyik sem')}`;
      }
      // Külön engedélyhez kötött modulok (előrendelés, liga)
      if (Array.isArray(payload.features)) {
        const features = sanitizeFeatures(payload.features);
        await db.collection('users').updateOne({ _id: target._id }, { $set: { features } });
        featureText += `; modulok: ${features.map(f => FEATURES[f]).join(', ') || 'nincs'}`;
      }
      await addLog(db, session.username, 'JOGOSULTSÁG', `${target.username} kezelhető játékai: ${categories === null ? 'minden játék' : (categories.join(', ') || 'egyik sem')}${featureText}`);
      return NextResponse.json({ success: true });
    }

    // --- ÚJ FELHASZNÁLÓ LÉTREHOZÁSA ideiglenes, egyszer használatos jelszóval (OWNER ONLY) ---
    if (actionType === 'CREATE_USER') {
      const ownerSession = await verifyOwner();
      if (!ownerSession) return NextResponse.json({ error: 'Csak Tulajdonos hozhat létre felhasználót!' }, { status: 403 });

      const newUsername = typeof payload?.username === 'string' ? payload.username.trim() : '';
      const newEmail = typeof payload?.email === 'string' ? payload.email.trim().toLowerCase() : '';
      const newRole = payload?.role === 'customer' ? 'customer' : 'admin';

      if (!/^[\p{L}\p{N}._-]{3,32}$/u.test(newUsername)) {
        return NextResponse.json({ error: 'A felhasználónév 3-32 karakter lehet, és csak betűt, számot, pontot, aláhúzást vagy kötőjelet tartalmazhat.' }, { status: 400 });
      }
      if (!isValidEmail(newEmail)) {
        return NextResponse.json({ error: 'Érvényes e-mail címet adj meg.' }, { status: 400 });
      }
      { const mail = await checkEmailDomain(newEmail); if (!mail.ok) return NextResponse.json({ error: mail.error, field: 'email', ...(mail.suggestion && { suggestion: mail.suggestion }) }, { status: 400 }); }

      const usersColl = db.collection('users');
      const dupEmail = await usersColl.findOne({ email: newEmail });
      const dupName = await usersColl.findOne({ username: newUsername }, { collation: { locale: 'en', strength: 2 } });
      if (dupEmail || dupName) {
        return NextResponse.json({ error: 'Ez az e-mail vagy felhasználónév már foglalt!' }, { status: 400 });
      }

      const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
      let tempPassword = '';
      for (let i = 0; i < 12; i++) tempPassword += ALPHABET[randomInt(ALPHABET.length)];

      const expiresAt = new Date(Date.now() + TEMP_PASSWORD_TTL_MS);
      await usersColl.insertOne({
        username: newUsername,
        email: newEmail,
        password: await bcrypt.hash(tempPassword, 10),
        role: newRole,
        // minden új szervező megkapja a személyes adatok 1. szintjét (név + üzenet)
        ...(newRole === 'admin' && { features: ['personalBasic'] }),
        mustChangePassword: true,
        tempPasswordExpires: expiresAt,
        createdAt: new Date(),
        createdBy: ownerSession.username,
      });
      await addLog(db, session.username, 'ÚJ FELHASZNÁLÓ', `Létrehozta: ${newUsername} (${newRole === 'admin' ? 'Admin' : 'Játékos'}), ideiglenes jelszóval.`);
      return NextResponse.json({ success: true, username: newUsername, email: newEmail, tempPassword, expiresAt });
    }

    // --- FELHASZNÁLÓK (OWNER ONLY) ---
    if (actionType === 'TOGGLE_ROLE' || actionType === 'DELETE_USER') {
      const ownerSession = await verifyOwner();
      if (!ownerSession) return NextResponse.json({ error: 'Csak Tulajdonos módosíthatja a fiókokat!' }, { status: 403 });

      // Tulajdonosi fiókot (a sajátot sem) nem lehet innen visszafokozni vagy törölni, különben elveszhet az egyetlen tulajdonos
      const target = await db.collection('users').findOne(getQuery(actionType === 'TOGGLE_ROLE' ? payload.targetUserId : payload.userId));
      if (!target) return NextResponse.json({ error: 'Felhasználó nem található.' }, { status: 404 });
      if (target.role === 'owner') return NextResponse.json({ error: 'Tulajdonosi fiók nem módosítható.' }, { status: 403 });

      if (actionType === 'TOGGLE_ROLE') {
        await db.collection('users').updateOne(getQuery(payload.targetUserId), { $set: { role: payload.makeAdmin ? 'admin' : 'customer' } });
        if (payload.makeAdmin) await grantLevel1(db, target._id);
        await addLog(db, session.username, 'JOGOSULTSÁG', `Jogosultságot módosított egy felhasználónál.`);
      } else {
        await db.collection('users').deleteOne(getQuery(payload.userId));
        await addLog(db, session.username, 'FIÓK TÖRLÉS', `Törölt egy fiókot.`);
      }
      return NextResponse.json({ success: true });
    }

    if (actionType === 'CHANGE_USER_PASSWORD') {
      const ownerSession = await verifyOwner();
      if (!ownerSession) return NextResponse.json({ error: 'Csak Tulajdonos cserélhet jelszót!' }, { status: 403 });
      const target = await db.collection('users').findOne(getQuery(payload.userId));
      if (!target) return NextResponse.json({ error: 'Felhasználó nem található.' }, { status: 404 });
      if (target.role === 'owner') return NextResponse.json({ error: 'Tulajdonosi fiók jelszava itt nem módosítható.' }, { status: 403 });
      const weakNew = passwordProblem(payload.newPassword, { username: target.username, email: target.email });
      if (weakNew) return NextResponse.json({ error: weakNew }, { status: 400 });

      const hashedPassword = await bcrypt.hash(payload.newPassword, 10);
      await db.collection('users').updateOne(getQuery(payload.userId), { $set: { password: hashedPassword }, $unset: { mustChangePassword: '', tempPasswordExpires: '' }, ...bumpSessionVersion }); // a régi belépései érvénytelenek
      await addLog(db, session.username, 'JELSZÓ CSERE', `Kicserélte egy fiók jelszavát.`);
      return NextResponse.json({ success: true });
    }

    if (actionType === 'CHANGE_OWN_PASSWORD') {
      const ownerSession = await verifyOwner();
      if (!ownerSession) {
        return NextResponse.json({ error: 'Csak Admin2 módosíthatja a saját jelszavát.' }, { status: 403 });
      }

      const { currentPassword, newPassword } = payload;
      if (typeof currentPassword !== 'string' || typeof newPassword !== 'string' || !currentPassword || !newPassword) {
        return NextResponse.json({ error: 'A jelenlegi és az új jelszó megadása kötelező.' }, { status: 400 });
      }
      const user = await db.collection('users').findOne(getQuery(ownerSession.id));
      if (!user) return NextResponse.json({ error: 'Felhasználó nem található.' }, { status: 404 });
      const weakOwn = passwordProblem(newPassword, { username: user.username, email: user.email });
      if (weakOwn) return NextResponse.json({ error: weakOwn }, { status: 400 });

      const isMatch = await bcrypt.compare(currentPassword, user.password);
      if (!isMatch) return NextResponse.json({ error: 'A jelenlegi jelszó hibás.' }, { status: 400 });

      const hashedPassword = await bcrypt.hash(newPassword, 10);
      // A többi eszközön kilépteti, ezen az eszközön új sütit ad (bent marad)
      const updated = await db.collection('users').findOneAndUpdate({ _id: user._id }, { $set: { password: hashedPassword }, ...bumpSessionVersion }, { returnDocument: 'after' });
      await addLog(db, session.username, 'SAJÁT JELSZÓ CSERE', 'Megváltoztatta a saját jelszavát.');
      return attachSession(NextResponse.json({ success: true }), updated);
    }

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

    // --- RENDSZER BEÁLLÍTÁSOK ÉS TILTÓLISTA ---
    if (actionType === 'TOGGLE_MAINTENANCE') {
      const ownerSession = await verifyOwner();
      if (!ownerSession) return NextResponse.json({ error: 'Csak Tulajdonos válthat karbantartási módot!' }, { status: 403 });

      await db.collection('settings').updateOne({ _id: 'global_settings' }, { $set: { isMaintenance: payload.isMaintenance === true } }, { upsert: true });
      await addLog(db, session.username, 'RENDSZER', `Karbantartás mód: ${payload.isMaintenance ? 'BEKAPCSOLVA' : 'KIKAPCSOLVA'}`);
      return NextResponse.json({ success: true });
    }

    if (actionType === 'BAN_EMAIL' || actionType === 'UNBAN_EMAIL') {
      const ownerSession = await verifyOwner();
      if (!ownerSession) {
        return NextResponse.json({ error: 'Csak Admin2 kezelheti a feketelistát!' }, { status: 403 });
      }
      const banEmail = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '';
      if (!isValidEmail(banEmail)) {
        return NextResponse.json({ error: 'Érvényes e-mail címet adj meg.' }, { status: 400 });
      }

      if (actionType === 'BAN_EMAIL') {
        await db.collection('blacklist').updateOne(
          { email: banEmail },
          { $set: { reason: payload.reason || '', date: new Date() } },
          { upsert: true }
        );
        await addLog(db, session.username, 'FEKETELISTA', `Letiltotta: ${banEmail}`);
      } else {
        await db.collection('blacklist').deleteOne({ email: banEmail });
        await addLog(db, session.username, 'FEKETELISTA', `Feloldotta: ${banEmail}`);
      }
      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ error: 'Ismeretlen művelet.' }, { status: 400 });
  } catch (error) {
    console.error('actions error:', error);
    await logSystemError('actions', error);
    return NextResponse.json({ error: 'Szerverhiba történt.' }, { status: 500 });
  }
}

// Minden sikeres művelet után a nyilvános naptár (eseményoldal, jelentkezés, weboldal heti programja) azonnal frissül;
// a takarítás után minden nyilvános adat (lib/publicCache.js)
export async function POST(request) {
  const actionType = await request.clone().json().then(b => b?.actionType).catch(() => null);
  const res = await handlePOST(request);
  if (res.status < 400) {
    if (actionType === 'CLEANUP_OLD_EVENTS') refreshPublic();
    else refreshPublic(TAG.naptar);
  }
  return res;
}
