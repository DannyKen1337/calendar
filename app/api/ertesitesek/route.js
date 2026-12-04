import { NextResponse } from 'next/server';
import { getTavernDb } from '@/lib/mongodb';
import { logSystemError } from '@/lib/systemLog';
import { consumeRateLimit } from '@/lib/rateLimit';
import { validSubscription, vapidKeys } from '@/lib/push';
import { cleanTopics, PUBLIC_SUBS } from '@/lib/broadcast';

export const dynamic = 'force-dynamic';

// A látogatók értesítései (lib/broadcast.js, components/Notifications.jsx). Belépés nincs: a készülék értesítési címe maga a
// titkos azonosító, csak az módosíthatja a választását, aki ismeri. POST: { action: 'read' | 'save' | 'remove', subscription, stores, games }
const bad = (error, status = 400) => NextResponse.json({ error }, { status });
const noStore = { headers: { 'Cache-Control': 'no-store' } };

export async function GET() {
  try {
    const { publicKey } = await vapidKeys(await getTavernDb());
    return NextResponse.json({ publicKey }, noStore);
  } catch (error) {
    await logSystemError('ertesitesek GET', error);
    return bad('Most nem elérhető.', 500);
  }
}

export async function POST(request) {
  try {
    const body = (await request.json().catch(() => null)) || {};
    const sub = validSubscription(body.subscription);
    if (!sub) return bad('Ezen a készüléken most nem kapcsolható be.');
    const db = await getTavernDb();
    const ip = (request.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'unknown';
    if (!(await consumeRateLimit(db, `ertesites-ip:${ip}`, 60, 60 * 60 * 1000))) return bad('Túl sok próbálkozás. Próbáld újra később.', 429);
    const subs = db.collection(PUBLIC_SUBS);
    if (body.action === 'read') {
      const found = await subs.findOne({ _id: sub.endpoint }, { projection: { stores: 1, games: 1 } });
      return NextResponse.json({ on: !!found, stores: found?.stores || [], games: found?.games || [] }, noStore);
    }
    if (body.action === 'remove') {
      await subs.deleteOne({ _id: sub.endpoint });
      return NextResponse.json({ success: true });
    }
    if (body.action === 'save') {
      const topics = cleanTopics(body);
      await subs.updateOne({ _id: sub.endpoint }, { $set: { keys: sub.keys, ...topics, updatedAt: new Date() }, $setOnInsert: { createdAt: new Date() } }, { upsert: true });
      return NextResponse.json({ success: true, ...topics });
    }
    return bad('Ismeretlen művelet.');
  } catch (error) {
    await logSystemError('ertesitesek POST', error);
    return bad('Most nem sikerült. Próbáld újra.', 500);
  }
}
