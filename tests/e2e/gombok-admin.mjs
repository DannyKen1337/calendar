// Minden gomb és kattintás, admin oldalak tulajdonosként (első fele, és telefonon az admin főoldal). Leírás: gombok-lib.mjs.
import { ok, summary } from './lib.mjs';
import { client, db, clickAll, makeBrowser, ADMIN, PHONE, ownTok } from './gombok-lib.mjs';

const b = await makeBrowser();
try {
  const c = await clickAll(b, ownTok, ADMIN.slice(0, 7), 'Admin oldalak (tulajdonos), 1. rész');
  await clickAll(b, ownTok, PHONE.filter(x => x.startsWith('/admin')), 'Admin telefonon', 402, 874);
  ok(c > 80, `elég sok gombot nyomott meg (${c})`);
  ok((await db.collection('tournaments').countDocuments()) === 3 && (await db.collection('table_bookings').findOne({}))?.status === 'pending', 'a kattintgatás semmit nem változtatott meg');
} finally {
  await b.b.close().catch(() => {}); await client.close(); summary();
}
