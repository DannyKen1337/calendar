// Az admin tetején nagy felhívás, ha új dolog vár (components/AdminAlerts.jsx): új asztalfoglalási kérés, új válasz a saját
// üzenetekre, új levél a postafiókban (jog szerint). A sor egész sora link a megfelelő helyre (44 px fölött), a „Később”
// elrejti, de egy újabb dolog újra megjeleníti. A levél megnyitása után már nem új (lib/inboxUnread.js). Telefonon is.
import { openDb, token, browser, page, ok, summary, wait, SHOTS, BASE } from './lib.mjs';

const { client, db } = await openDb();
const owner = (await db.collection('users').insertOne({ username: 'FelhivasTulaj', email: 'tulaj@pelda.hu', password: 'x', role: 'owner', lastSeenChangelog: '9999' })).insertedId;
const org = (await db.collection('users').insertOne({ username: 'SimaSzervezo', email: 'sz@pelda.hu', password: 'x', role: 'admin', features: [], allowedStores: ['debrecen'], lastSeenChangelog: '9999' })).insertedId;
const pad = (n) => String(n).padStart(2, '0');
const day = (o) => { const d = new Date(); d.setDate(d.getDate() + o); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
await db.collection('table_bookings').insertMany([
  { name: 'Foglaló Feri', email: 'feri@pelda.hu', phone: '+36301234567', store: 'debrecen', date: day(3), from: '16:00', to: '18:00', maxPeople: 4, status: 'pending', createdAt: new Date() },
  { name: 'Foglaló Fanni', email: 'fanni@pelda.hu', phone: '+36301234568', store: 'debrecen', date: day(4), from: '16:00', to: '18:00', maxPeople: 6, status: 'pending', createdAt: new Date() },
  { name: 'Régi Rezső', email: 'r@pelda.hu', phone: '+36301234569', store: 'debrecen', date: day(2), from: '16:00', to: '18:00', maxPeople: 2, status: 'accepted', createdAt: new Date() },
]);
await db.collection('message_threads').insertOne({ kind: 'registration', refId: 'x', toName: 'Kata', toEmail: 'k@pelda.hu', createdById: String(owner), createdBy: 'FelhivasTulaj', createdAt: new Date(), lastAt: new Date(), token: '0123456789abcdef01234567', unread: true, messages: [] });
await db.collection('inbox_mails').insertMany([
  { _id: '<uj1@teszt>', from: { name: 'Kérdező Kata', address: 'kata@pelda.hu' }, to: [], subject: 'Lesz Commander szombaton?', date: new Date(), storedAt: new Date(), text: 'Szia!', attachments: [] },
  { _id: '<regi@teszt>', from: { name: 'Régi', address: 'r@pelda.hu' }, to: [], subject: 'Régi levél', date: new Date('2026-11-01T10:00:00Z'), storedAt: new Date('2026-11-01T10:00:00Z'), text: 'régi', attachments: [] },
  { _id: '<valasz@teszt>', from: { name: 'Kata', address: 'k@pelda.hu' }, to: [], subject: 'Re: jelentkezés', date: new Date(), storedAt: new Date(), text: 'köszi', attachments: [], threadId: 'x' },
]);
const own = await token(owner, 'FelhivasTulaj', 'owner');
const read = (p) => p.evaluate(() => { const box = document.querySelector('[data-felhivas]'); if (!box) return null; return { title: box.querySelector('h2')?.textContent, rows: [...box.querySelectorAll('[data-felhivas-sor]')].map(a => ({ key: a.dataset.felhivasSor, text: a.textContent, href: a.getAttribute('href'), h: a.getBoundingClientRect().height })) }; });

const b = await browser();
try {
  const p = await page(b, own, 402, 874);
  await p.goto(`${BASE}/admin`, { waitUntil: 'networkidle2', timeout: 240000 });
  await p.waitForSelector('[data-felhivas]', { timeout: 60000 }).catch(() => {});
  const a = await read(p);
  ok(!!a && /4 új teendő/.test(a.title), `nagy felhívás az admin tetején (${a?.title})`);
  ok(a?.rows.map(r => r.key).join(',') === 'foglalas,uzenet,level', `sorok: foglalás, üzenet, levél (${a?.rows.map(r => r.key).join(',')})`);
  ok(/2 új asztalfoglalási kérés/.test(a?.rows[0]?.text) && /Új válasz az üzenetedre/.test(a?.rows[1]?.text) && /Új levél érkezett/.test(a?.rows[2]?.text), 'a darabszámok: 2 foglalás (az elfogadott nem), 1 válasz, 1 levél (a régi és a szál válasza nem)');
  ok(a?.rows.every(r => r.h >= 44) && a.rows[1].href === '/admin/uzenetek' && a.rows[2].href === '/admin/levelek', 'az egész sor link, legalább 44 px');
  const top = await p.evaluate(() => { const r = document.querySelector('[data-felhivas]').getBoundingClientRect(); const first = document.querySelector('main').firstElementChild.getBoundingClientRect(); return { y: r.top, sameAsFirst: Math.abs(r.top - first.top) < 2 }; });
  ok(top.sameAsFirst, 'a tartalom tetején van (az események előtt)');
  ok((await p.evaluate(() => document.documentElement.scrollWidth)) === 402, 'telefonon nincs vízszintes görgetés');
  await p.screenshot({ path: `${SHOTS}admin-felhivas-telefon.jpg`, quality: 60 });

  // a foglalás sora a Foglalások fülre visz (helyben), ott a foglalás sora nem kell
  await p.click('[data-felhivas-sor="foglalas"]');
  await wait(600);
  ok(/lap=foglalasok/.test(p.url()) && /Asztalfoglalások/.test(await p.evaluate(() => document.querySelector('main h1')?.textContent || '')), `a foglalás sora a Foglalások fülre visz (${p.url().replace(BASE, '')})`);
  ok(!(await p.$('[data-felhivas-sor="foglalas"]')) && !!(await p.$('[data-felhivas-sor="level"]')), 'a Foglalások fülön a foglalás sora nem, a többi igen');

  // Később: elrejti; újratöltve is rejtve, amíg nem jön újabb
  await p.goto(`${BASE}/admin`, { waitUntil: 'networkidle2' });
  await p.waitForSelector('[data-felhivas-kesobb]', { timeout: 30000 });
  await p.click('[data-felhivas-kesobb]');
  await wait(300);
  ok(!(await p.$('[data-felhivas]')), 'a „Később” elrejti');
  await p.reload({ waitUntil: 'networkidle2' });
  await wait(1500);
  ok(!(await p.$('[data-felhivas]')), 'újratöltve is rejtve marad (ugyanazok a teendők)');
  await db.collection('inbox_mails').insertOne({ _id: '<uj2@teszt>', from: { name: 'Új Ödön', address: 'o@pelda.hu' }, to: [], subject: 'Még egy kérdés', date: new Date(), storedAt: new Date(), text: 'Szia!', attachments: [] });
  await p.waitForSelector('[data-felhivas]', { timeout: 30000 }).catch(() => {});
  ok(/2 új levél érkezett/.test((await read(p))?.rows.find(r => r.key === 'level')?.text || ''), 'egy újabb levél (a háttérfrissítéssel) újra megjeleníti');

  // a levél megnyitása után már nem új; a listában jelölve volt
  const lp = await page(b, own, 1280, 900);
  await lp.goto(`${BASE}/admin/levelek`, { waitUntil: 'networkidle2' });
  await lp.waitForSelector('[data-level]', { timeout: 30000 });
  const marks = await lp.$$eval('[data-level]', els => els.filter(e => e.querySelector('[data-uj-level]')).map(e => e.dataset.level));
  ok(marks.sort().join(',') === '<uj1@teszt>,<uj2@teszt>', `a listában az új levelek jelölve (${marks.join(', ')})`);
  await lp.click('[data-level="<uj1@teszt>"]');
  await wait(1200);
  const after = await (await fetch(`${BASE}/api/admin-data`, { headers: { Cookie: `tavern_session=${own}` } })).json();
  ok(after.inbox?.unread === 1, `megnyitás után eggyel kevesebb új levél (${after.inbox?.unread})`);

  // jog nélkül: se foglalás, se levél sor (a saját üzenet válasza nélkül nincs felhívás)
  const sp = await page(b, await token(org, 'SimaSzervezo', 'admin'), 402, 874);
  await sp.goto(`${BASE}/admin`, { waitUntil: 'networkidle2' });
  await wait(1500);
  ok(!(await sp.$('[data-felhivas]')), 'jog nélküli szervezőnél nincs felhívás');
  console.log('  böngészőhibák:', [...p.errs, ...lp.errs, ...sp.errs].join(' | ') || 'nincs');
} finally {
  await b.close(); await client.close(); summary();
}
