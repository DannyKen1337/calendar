// Minden gomb és kattintás, nyilvános oldalak (asztali és telefon). A működés leírása: gombok-lib.mjs.
import { ok, summary } from './lib.mjs';
import { client, db, clickAll, makeBrowser, PUBLIC, PHONE } from './gombok-lib.mjs';

const b = await makeBrowser();
try {
  const c1 = await clickAll(b, null, PUBLIC, 'Nyilvános oldalak');
  await clickAll(b, null, PHONE.filter(x => !x.startsWith('/admin')), 'Nyilvános oldalak telefonon', 402, 874);
  ok(c1 > 80, `elég sok gombot nyomott meg (${c1})`);
  ok((await db.collection('tournaments').countDocuments()) === 3 && (await db.collection('table_bookings').findOne({}))?.status === 'pending', 'a kattintgatás semmit nem változtatott meg');
} finally {
  await b.b.close().catch(() => {}); await client.close(); summary();
}
