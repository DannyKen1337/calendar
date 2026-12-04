import { NextResponse, after } from 'next/server';
import { getTavernDb } from '@/lib/mongodb';
import { verifyAdmin } from '@/lib/auth';
import { appUrl } from '@/lib/mailer';
import { logSystemError } from '@/lib/systemLog';
import { canManageCategory, canManageStore, hasFeature } from '@/lib/permissions';
import { pushToUser } from '@/lib/push';
import { audience, BROADCASTS, checkBroadcast, DAILY_LIMIT, GAMES, PUBLIC_SUBS, sendBroadcast, STORE_IDS } from '@/lib/broadcast';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

// Értesítés a látogatóknak (/admin/ertesitesek, „Értesítés küldése” jog; a kezelt boltok és játékok látogatóinak).
// GET: mit választhat, hányan vannak, és a korábbi küldések. POST: { action: 'count' | 'test' | 'send', … }
const bad = (error, status = 400) => NextResponse.json({ error }, { status });

async function allowed() {
  const session = await verifyAdmin();
  if (!session) return { no: bad('Nincs jogosultság.', 401) };
  if (!hasFeature(session, 'broadcast')) return { no: bad('Nincs jogod értesítést küldeni. A tulajdonos adhat hozzáférést.', 403) };
  return { session, rights: { canStore: (id) => canManageStore(session, id), canGame: (g) => canManageCategory(session, g) } };
}

const count = (db, target) => db.collection(PUBLIC_SUBS).countDocuments(audience(target));
const view = (b) => ({ id: b._id, title: b.title, body: b.body, url: b.url, stores: b.stores, game: b.game, by: b.by, at: b.at, status: b.status, sent: b.sent || 0 });

export async function GET() {
  const { no, session, rights } = await allowed();
  if (no) return no;
  try {
    const db = await getTavernDb();
    const stores = STORE_IDS.filter(rights.canStore);
    const [total, history, devices] = await Promise.all([
      stores.length ? count(db, { stores }) : 0,
      db.collection(BROADCASTS).find({}).sort({ at: -1 }).limit(20).toArray(),
      db.collection('push_subscriptions').countDocuments({ userId: String(session.id) }),
    ]);
    return NextResponse.json({ stores, games: GAMES.filter(rights.canGame), total, devices, history: history.map(view) });
  } catch (error) {
    await logSystemError('admin-broadcast GET', error);
    return bad('Most nem tölthető be.', 500);
  }
}

export async function POST(request) {
  const { no, session, rights } = await allowed();
  if (no) return no;
  try {
    const body = (await request.json().catch(() => null)) || {};
    const db = await getTavernDb();
    const subject = appUrl(request);
    if (body.action === 'count') {
      const stores = STORE_IDS.filter(id => Array.isArray(body.stores) && body.stores.includes(id) && rights.canStore(id));
      const game = GAMES.includes(body.game) && rights.canGame(body.game) ? body.game : null;
      return NextResponse.json({ count: stores.length ? await count(db, { stores, game }) : 0 });
    }
    const { error, value } = checkBroadcast(body, rights);
    if (error) return bad(error);
    if (body.action === 'test') {
      const sent = await pushToUser(db, session.id, { title: value.title, body: value.body, url: value.url, tag: 'ertesites-proba' }, { subject });
      return sent ? NextResponse.json({ success: true, sent }) : bad('Nincs olyan készüléked, amelyen be vannak kapcsolva az admin értesítései (Továbbiak › Fiók).', 409);
    }
    if (body.action !== 'send') return bad('Ismeretlen művelet.');
    const id = String(body.id || '');
    if (!/^[0-9a-f-]{36}$/.test(id)) return bad('Hibás kérés. Frissítsd az oldalt.');
    const log = db.collection(BROADCASTS);
    const today = await log.countDocuments({ byId: String(session.id), at: { $gte: new Date(Date.now() - 24 * 3600 * 1000) }, _id: { $ne: id } });
    if (today >= DAILY_LIMIT) return bad(`Egy nap legfeljebb ${DAILY_LIMIT} értesítést küldhetsz.`, 429);
    const target = await count(db, value);
    if (!target) return bad('Ezzel a választással most senki nem kapná meg.', 409);
    try {
      await log.insertOne({ _id: id, ...value, by: session.username, byId: String(session.id), at: new Date(), target, status: 'new' });
    } catch (err) {
      if (err?.code === 11000) return NextResponse.json({ success: true, target, again: true }); // dupla koppintás: már megy
      throw err;
    }
    await db.collection('audit_logs').insertOne({ adminName: session.username, action: 'ÉRTESÍTÉS', details: `„${value.title}”, ${target} készülékre (${value.stores.join(', ')}${value.game ? `, ${value.game}` : ''})`, date: new Date() });
    after(() => sendBroadcast(db, id, { subject }).catch((err) => logSystemError('értesítés kiküldése', err)));
    return NextResponse.json({ success: true, target });
  } catch (error) {
    await logSystemError('admin-broadcast POST', error);
    return bad('Most nem sikerült. Próbáld újra.', 500);
  }
}
