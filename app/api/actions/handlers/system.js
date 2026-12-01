// Admin műveletek – Rendszer: karbantartás, feketelista.
// (app/api/actions/route.js hívja; a ctx a route közös adatai. Ha nem ismeri a műveletet: null.)
import { NextResponse } from 'next/server';
import { verifyOwner } from '@/lib/auth';
import { isValidEmail } from '@/lib/rateLimit';
import { addLog } from '../common';

export async function handle({ actionType, payload, session, db }) {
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
  return null;
}
