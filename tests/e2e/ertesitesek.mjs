// Értesítés a látogatóknak (lib/broadcast.js): bekapcsolás az alkalmazásban (bolt, játék), módosítás, kikapcsolás, ajánlókártya;
// küldés az adminból joggal, megerősítéssel, dupla küldés nélkül; jogok boltonként és játékonként. Éles builden fut (a látogatói
// rész a nyilvános service workerre épül); a böngésző feliratkozása és a kézbesítés itt utánzat, valódi készülékre nem megy semmi.
import { openDb, token, browser, page, ok, summary, wait, SHOTS, BASE } from './lib.mjs';

const { client, db } = await openDb();
const ids = (await db.collection('users').insertMany([
  { username: 'Tulaj', email: 'o@x.hu', password: 'x', role: 'owner', lastSeenChangelog: '9999' },
  { username: 'Miskolci', email: 'm@x.hu', password: 'x', role: 'admin', features: ['broadcast'], allowedStores: ['miskolc'], allowedCategories: ['Pokémon TCG'], lastSeenChangelog: '9999' },
  { username: 'Jogtalan', email: 'j@x.hu', password: 'x', role: 'admin', features: [], lastSeenChangelog: '9999' },
])).insertedIds;
const tok = { owner: await token(ids[0], 'Tulaj', 'owner'), misk: await token(ids[1], 'Miskolci', 'admin'), none: await token(ids[2], 'Jogtalan', 'admin') };
const d = new Date(); d.setDate(d.getDate() + 4);
const evId = String((await db.collection('tournaments').insertOne({ name: 'Értesítős kupa', date: `${d.toLocaleDateString('sv-SE')}T10:30`, category: 'Pokémon TCG', store: 'miskolc', max_players: 16, current_players: 0, is_open: true })).insertedId);
const keys = { p256dh: `B${'A'.repeat(86)}`, auth: 'a'.repeat(22) };
const device = (n) => ({ endpoint: `https://fcm.googleapis.com/fcm/send/teszt-${n}`, keys });
const api = async (path, body, t) => { const r = await fetch(`${BASE}${path}`, { method: body ? 'POST' : 'GET', headers: { ...(t && { Cookie: `tavern_session=${t}` }), ...(body && { 'Content-Type': 'application/json' }) }, body: body && JSON.stringify(body) }); return { status: r.status, data: await r.json().catch(() => null) }; };
const pub = (body) => api('/api/ertesitesek', body);
const adm = (body, t = tok.owner) => api('/api/admin-broadcast', body, t);
const uuid = () => crypto.randomUUID();

const b = await browser();
try {
  // --- a látogatói végpont ---
  ok(/^[A-Za-z0-9_-]{80,}$/.test((await pub()).data?.publicKey || ''), 'a nyilvános kulcs belépés nélkül elérhető');
  ok((await pub({ action: 'save', subscription: { endpoint: 'https://gonosz.example.com/x', keys } })).status === 400, 'idegen cím nem iratkozhat fel');
  await pub({ action: 'save', subscription: device('deb'), stores: ['debrecen', 'nincs'], games: ['Magic: The Gathering'] });
  await pub({ action: 'save', subscription: device('misk'), stores: ['miskolc'], games: [] });
  const saved = await db.collection('public_push').findOne({ _id: device('deb').endpoint });
  ok(saved.stores.join() === 'debrecen' && saved.games.join() === 'Magic: The Gathering' && Object.keys(saved).sort().join() === '_id,createdAt,games,keys,stores,updatedAt', 'csak a választás és az eszköz címe tárolódik');
  ok((await pub({ action: 'read', subscription: device('misk') })).data.on === true && (await pub({ action: 'read', subscription: device('nincs') })).data.on === false, 'a saját választás visszaolvasható');

  // --- jogok ---
  ok((await adm(null, '')).status === 401 && (await adm(null, tok.none)).status === 403, 'belépés vagy jog nélkül nem érhető el');
  const draft = { title: 'Kupa', body: 'Gyertek!', url: `/esemeny/${evId}`, stores: ['miskolc'], game: null };
  const view = (await adm(null, tok.misk)).data;
  ok(view.stores.join() === 'miskolc' && view.games.join() === 'Pokémon TCG' && view.total === 1, `a szervező csak a saját boltját és játékát látja (${JSON.stringify(view).slice(0, 80)})`);
  ok((await adm({ action: 'send', id: uuid(), ...draft, stores: ['miskolc', 'debrecen'] }, tok.misk)).status === 400 && (await adm({ action: 'send', id: uuid(), ...draft, game: 'Riftbound' }, tok.misk)).status === 400, 'más bolt vagy játék látogatóinak nem küldhet');
  ok((await adm({ action: 'send', id: uuid(), ...draft, url: 'https://gonosz.hu' })).status === 400 && (await adm({ action: 'send', id: uuid(), ...draft, url: '/admin' })).status === 400, 'idegen vagy admin oldalra nem vihet');
  ok((await adm({ action: 'count', stores: ['debrecen', 'miskolc'], game: 'Pokémon TCG' })).data.count === 1 && (await adm({ action: 'count', stores: ['debrecen', 'miskolc'], game: 'Magic: The Gathering' })).data.count === 2, 'a játékszűrő a „mindegyik játék” feliratkozókat is számolja');
  ok((await adm({ action: 'send', id: uuid(), ...draft, stores: ['jatekceh'] })).status === 409, 'ha senki nem kapná meg, nem indul el');
  const id = uuid();
  const twice = await Promise.all([adm({ action: 'send', id, ...draft }), adm({ action: 'send', id, ...draft })]);
  for (let i = 0; i < 40 && (await db.collection('push_broadcasts').findOne({ _id: id }))?.status !== 'done'; i++) await wait(250);
  ok(twice.every(r => r.status === 200) && (await db.collection('push_broadcasts').countDocuments()) === 1 && (await db.collection('audit_logs').countDocuments({ action: 'ÉRTESÍTÉS' })) === 1, 'dupla küldésből egy lesz, és naplózza');
  await db.collection('push_broadcasts').insertMany(Array.from({ length: 10 }, (_, i) => ({ _id: `regi-${i}`, ...draft, by: 'Miskolci', byId: String(ids[1]), at: new Date(), status: 'done', sent: 1 })));
  ok((await adm({ action: 'send', id: uuid(), ...draft }, tok.misk)).status === 429, 'naponta legfeljebb 10 küldés');
  await db.collection('push_broadcasts').deleteMany({ _id: /^regi-/ });

  // --- látogató, az alkalmazásban (a böngésző feliratkozása utánzat) ---
  const v = await page(b, null, 402, 874);
  await v.evaluateOnNewDocument((sub) => {
    localStorage.setItem('tavern_selected_store', 'debrecen');
    Object.defineProperty(Navigator.prototype, 'standalone', { get: () => true, configurable: true });
    const perm = () => localStorage.getItem('t-engedely') || 'default';
    Object.defineProperty(Notification, 'permission', { get: perm, configurable: true });
    Notification.requestPermission = async () => { localStorage.setItem('t-engedely', 'granted'); return 'granted'; };
    const fake = { toJSON: () => sub, unsubscribe: async () => { localStorage.removeItem('t-fel'); return true; } };
    PushManager.prototype.getSubscription = async () => (localStorage.getItem('t-fel') ? fake : null);
    PushManager.prototype.subscribe = async () => { localStorage.setItem('t-fel', '1'); return fake; };
  }, device('telefon'));
  await v.goto(`${BASE}/naptar`, { waitUntil: 'networkidle2' });
  await v.waitForSelector('[data-ertesites-ajanlat]', { timeout: 12000 }).catch(() => {});
  ok(!!(await v.$('[data-ertesites-ajanlat]')) && (await v.evaluate(() => document.querySelector('[data-ertesites-ajanlat]').getBoundingClientRect().bottom <= document.querySelector('[data-app-sav]').getBoundingClientRect().top)), 'az alkalmazás felajánlja, a menüsáv fölött');
  await v.screenshot({ path: `${SHOTS}ertesites-ajanlat.jpg`, quality: 70 });
  await v.evaluate(() => document.querySelector('[data-ertesites-ajanlat] button').click());
  await v.waitForSelector('[data-ertesitesek][open]', { timeout: 5000 });
  const pick = (text) => v.evaluate((t) => [...document.querySelectorAll('[data-ertesitesek] label')].find(l => l.textContent === t).querySelector('input').click(), text);
  await pick('Tavern Miskolc'); await pick('JátékCéh'); await pick('Pokémon TCG');
  const fit = await v.evaluate(() => { const r = document.querySelector('[data-ertesitesek]').getBoundingClientRect(); return { in: r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, small: [...document.querySelectorAll('[data-ertesitesek] button, [data-ertesitesek] label')].filter(e => e.offsetHeight < 44).length }; });
  ok(fit.in && !fit.small, `az ablak elfér, minden gomb legalább 44 px (${JSON.stringify(fit)})`);
  await v.click('[data-ertesites-be]');
  await v.waitForSelector('[data-ertesitesek="be"]', { timeout: 10000 }).catch(() => {});
  let mine = await db.collection('public_push').findOne({ _id: device('telefon').endpoint });
  ok(mine?.stores.join() === 'debrecen' && mine?.games.join() === 'Pokémon TCG', `bekapcsolva, a választott bolttal és játékkal (${mine?.stores}, ${mine?.games})`);
  await v.screenshot({ path: `${SHOTS}ertesites-be.jpg`, quality: 70 });
  await v.reload({ waitUntil: 'networkidle2' });
  await v.evaluate(() => document.querySelector('[data-ertesitesek-gomb]').click());
  await v.waitForSelector('[data-ertesitesek="be"][open]', { timeout: 8000 }).catch(() => {});
  ok(await v.evaluate(() => { const on = (t) => [...document.querySelectorAll('[data-ertesitesek] label')].find(l => l.textContent === t).querySelector('input').checked; return on('Tavern Debrecen') && !on('Tavern Miskolc') && on('Pokémon TCG') && !on('Mindegyik'); }), 'újranyitva a saját választása látszik');
  await pick('Mindegyik'); await v.click('[data-ertesites-be]'); await wait(1200);
  mine = await db.collection('public_push').findOne({ _id: device('telefon').endpoint });
  ok(mine?.games.length === 0, 'módosítható');
  await v.click('[data-ertesites-ki]'); await wait(1200);
  ok(!(await db.collection('public_push').findOne({ _id: device('telefon').endpoint })), 'kikapcsolva az eszköz címe is törlődik');
  ok(!(await v.$('[data-ertesites-ajanlat]')), 'utána nem ajánlja fel újra');

  // --- küldés az adminból ---
  const a = await page(b, tok.owner, 402, 1200);
  await a.goto(`${BASE}/admin`, { waitUntil: 'networkidle2' });
  await a.waitForSelector('nav[aria-label="Gyors gombok"] a[href="/admin/ertesitesek"]', { timeout: 30000 }).catch(() => {});
  const quick = await a.$eval('nav[aria-label="Gyors gombok"]', n => ({ rows: Object.values([...n.children].reduce((m, e) => { const y = Math.round(e.getBoundingClientRect().top); m[y] = (m[y] || 0) + 1; return m; }, {})), scroll: n.scrollWidth - n.clientWidth, out: [...n.children].some(e => e.getBoundingClientRect().right > innerWidth), h: Math.min(...[...n.children].map(e => e.offsetHeight)) }));
  ok(quick.scroll <= 0 && !quick.out && quick.h >= 44 && Math.max(...quick.rows) - Math.min(...quick.rows) <= 1, `a gyorsgombok mind látszanak, teli sorokban (${quick.rows.join(' + ')})`);
  await a.goto(`${BASE}/admin/ertesitesek`, { waitUntil: 'networkidle2' });
  await a.waitForSelector('[data-ertesites-kuldo]', { timeout: 30000 });
  ok(await a.$eval('[data-kuldes]', e => e.disabled), 'üresen nem küldhető');
  await a.type('[data-cim]', 'Pokémon kupa'); await a.type('[data-szoveg]', 'Még 8 hely van.');
  await a.waitForFunction(() => document.querySelector('[data-elerheto]').dataset.elerheto === '2', { timeout: 8000 }).catch(() => {});
  ok((await a.$eval('[data-elonezet-cim]', e => e.textContent)) === 'Pokémon kupa' && (await a.$eval('[data-elerheto]', e => e.dataset.elerheto)) === '2', 'élő előnézet, és látszik, hány készülékre megy');
  await a.click('[data-bolt="debrecen"]');
  await a.waitForFunction(() => document.querySelector('[data-elerheto]').dataset.elerheto === '1', { timeout: 8000 }).catch(() => {});
  ok((await a.$eval('[data-elerheto]', e => e.dataset.elerheto)) === '1', 'a bolt kikapcsolásával kevesebb');
  await a.screenshot({ path: `${SHOTS}ertesites-kuldes.jpg`, quality: 70 });
  const before = await db.collection('push_broadcasts').countDocuments();
  await a.click('[data-kuldes]'); await wait(700);
  ok(/Elküldöd 1 készülékre/.test(await a.evaluate(() => document.querySelector('.ant-popover')?.innerText || '')) && (await db.collection('push_broadcasts').countDocuments()) === before, 'küldés előtt megerősítést kér');
  await a.evaluate(() => [...document.querySelectorAll('.ant-popover button')].find(x => x.textContent.trim() === 'Küldés').click());
  await a.waitForFunction(() => [...document.querySelectorAll('[data-kuldve] b')].some(e => e.textContent === 'Pokémon kupa'), { timeout: 15000 }).catch(() => {});
  ok((await db.collection('push_broadcasts').countDocuments()) === before + 1 && (await a.$eval('[data-cim]', e => e.value)) === '', 'elküldve, az előzmények között, az űrlap kiürül');
  ok((await a.evaluate(() => document.documentElement.scrollWidth)) <= 402, 'telefonon nincs vízszintes görgetés');
  ok(!v.errs.length && !a.errs.length, `nincs böngészőhiba (${[...v.errs, ...a.errs].join(' | ') || 'nincs'})`);
} finally {
  await b.close();
  await client.close();
}
summary();
