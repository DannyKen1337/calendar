// Minden gomb és kattintás, admin oldalak tulajdonosként (második fele). Leírás: gombok-lib.mjs.
import { ok, summary } from './lib.mjs';
import { client, db, clickAll, makeBrowser, ADMIN, ownTok } from './gombok-lib.mjs';

const b = await makeBrowser();
try {
  const c = await clickAll(b, ownTok, (process.env.GOMB_LAPOK ? process.env.GOMB_LAPOK.split(',') : ADMIN.slice(7)), 'Admin oldalak (tulajdonos), 2. rész');
  ok(c > (process.env.GOMB_LAPOK ? 0 : 50), `elég sok gombot nyomott meg (${c})`);
  ok((await db.collection('tournaments').countDocuments()) === 3 && (await db.collection('table_bookings').findOne({}))?.status === 'pending', 'a kattintgatás semmit nem változtatott meg');
} finally {
  await b.b.close().catch(() => {}); await client.close(); summary();
}
