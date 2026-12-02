// Prerelease: helytartás és azonnali frissítés (2026-12-02, a felhasználó kérése; lib/seatHolds.js, lib/useLiveVersion.js).
// Aki kijelöl egy dátumot, annak a helyét 1 percig tartjuk; sok egyszerre érkező foglalásból és jelentkezésből is pontosan
// annyi jut be, ahány hely van; a lejárt tartás után a várólista eleje bejut. Jelentkezés, törlés és módosítás után a nyitott
// jelentkező oldal, naptár és admin újratöltés nélkül, pár másodpercen belül frissül.
import { openDb, token, browser, page, ok, summary, wait, SHOTS, BASE } from './lib.mjs';

const { client, db } = await openDb();
const col = db.collection('tournaments');
const pad = (n) => String(n).padStart(2, '0');
const day = (o) => { const d = new Date(); d.setDate(d.getDate() + o); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const owner = (await db.collection('users').insertOne({ username: 'EloTulaj', email: 'elo@pelda.hu', password: 'x', role: 'owner', lastSeenChangelog: '9999' })).insertedId;
const tok = await token(owner, 'EloTulaj', 'owner');
const ins = async (name, o, max) => String((await col.insertOne({ name, date: `${day(o)}T10:30`, category: 'Pokémon TCG', store: 'debrecen', eventType: 'prerelease', max_players: max, current_players: 0, queue_count: 0, is_open: true, createdAt: new Date() })).insertedId);
const SOK = await ins('Sokan egyszerre', 10, 3);
const TART = await ins('Egyetlen hely', 11, 1);
const ELO = await ins('Élő dátum', 12, 5);

let n = 0;
const api = async (body, ip = `10.6.${Math.floor(++n / 200)}.${n % 200}`) => {
  const r = await fetch(`${BASE}/api/prerelease`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': ip }, body: JSON.stringify({ place: 'debrecen', ...body }) });
  return { status: r.status, data: await r.json().catch(() => ({})) };
};
const holder = (i) => `bongeszo-azonosito-${pad(i)}`;
const hold = (i, ids, ip) => api({ action: 'hold', holder: holder(i), eventIds: ids }, ip);
const reg = (i, id, withHold = false) => api({ action: 'register', lastName: `Vezeték${i}`, firstName: 'Anna', email: `elo${i}@pelda.hu`, city: 'Debrecen', eventIds: [id], ...(withHold && { holder: holder(i) }) });
const evt = (name) => col.findOne({ name });
const act = (actionType, payload) => fetch(`${BASE}/api/actions`, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: `tavern_session=${tok}` }, body: JSON.stringify({ actionType, payload }) }).then(x => x.status);
// mennyi idő alatt teljesül az oldalon (újratöltés nélkül); -1: nem
const within = async (p, fn, arg, ms = 12000) => { const t = Date.now(); try { await p.waitForFunction(fn, { timeout: ms, polling: 100 }, arg); return Date.now() - t; } catch { return -1; } };

const b = await browser();
const guest = await browser(); // belépés nélküli látogató (a süti böngészőnként közös)
try {
  // --- sokan egyszerre ---
  const holds = await Promise.all(Array.from({ length: 12 }, (_, i) => hold(i, [SOK])));
  ok(holds.filter(h => h.data.held?.includes(SOK)).length === 3 && (await evt('Sokan egyszerre')).holds.length === 3, '12 egyszerre érkező foglalásból pontosan 3 kap helyet (3 férőhely)');
  const outsider = await reg(20, SOK);
  ok(outsider.data.results?.[0]?.isQueue === true, 'a tartott helyre más nem tud beülni: várólistára kerül');
  const winners = holds.map((h, i) => (h.data.held?.length ? i : -1)).filter(i => i >= 0);
  const won = await Promise.all(winners.map(i => reg(i, SOK, true)));
  ok(won.every(w => w.data.results?.[0]?.isQueue === false), 'akinek tartottuk a helyét, mind bejut');
  const rest = await Promise.all(Array.from({ length: 10 }, (_, i) => reg(30 + i, SOK)));
  const e1 = await evt('Sokan egyszerre');
  const st = await db.collection('registrations').aggregate([{ $match: { tournamentId: SOK } }, { $group: { _id: '$status', n: { $sum: 1 } } }]).toArray();
  ok(rest.every(r => r.data.results?.[0]?.isQueue) && e1.current_players === 3 && e1.queue_count === 11 && st.find(x => x._id === 'Aktív')?.n === 3 && st.find(x => x._id === 'Várólista')?.n === 11 && !e1.holds.length, `sosem jut be több, mint ahány hely van (${e1.current_players} bent, ${e1.queue_count} várólistán)`);
  ok(!(await hold(50, [SOK])).data.held.length, 'ha betelt és várnak, nem ad tartást');

  // --- egyetlen hely: tartás, lejárat, a sor rendezése ---
  ok((await hold(60, [TART])).data.held.join() === TART && !(await hold(61, [TART])).data.held.length, 'az utolsó helyet csak az első kapja meg');
  ok((await hold(60, [TART])).data.held.join() === TART, 'a saját foglalását meghosszabbíthatja');
  ok((await reg(62, TART)).data.results[0].isQueue === true, 'közben a másik várólistára kerül');
  ok((await hold(60, [TART])).data.held.join() === TART, 'a tartás akkor is hosszabbítható, ha már várnak');
  await col.updateOne({ name: 'Egyetlen hely' }, { $set: { 'holds.0.until': new Date(Date.now() - 1000) } });
  await fetch(`${BASE}/api/prerelease?place=debrecen`);
  for (let i = 0; i < 30 && (await evt('Egyetlen hely')).queue_count; i++) await wait(200);
  const e2 = await evt('Egyetlen hely');
  ok(e2.current_players === 1 && e2.queue_count === 0 && (await db.collection('registrations').findOne({ email: 'elo62@pelda.hu' })).status === 'Aktív', 'ha a tartás lejárt, a várólista eleje magától bejut');
  ok((await reg(60, TART, true)).data.results[0].isQueue === true, 'a lejárt tartással már nem lehet bejutni');
  const ipHolds = await Promise.all(Array.from({ length: 4 }, (_, i) => hold(70 + i, [ELO], '10.9.9.9')));
  ok(ipHolds.every(h => h.data.held.length === 1), 'egy hálózatról (bolti wifi) többen is kaphatnak helyet');
  await Promise.all(ipHolds.map((_, i) => hold(70 + i, [], '10.9.9.9')));
  ok(!(await evt('Élő dátum')).holds.length, 'az elengedett helyek rögtön felszabadulnak');
  ok((await api({ action: 'hold', holder: '$holds', eventIds: [ELO] })).status === 400, 'hibás azonosítóval nincs tartás');
  await hold(60, [ELO]);
  const leaks = await Promise.all([['/api/public-data'], ['/api/admin-data', tok], [`/esemeny/${ELO}`], ['/api/prerelease?place=debrecen'], ['/pokemon/prerelease-debrecen']].map(async ([u, t]) => (await (await fetch(BASE + u, { headers: t ? { Cookie: `tavern_session=${t}` } : {} })).text()).includes(holder(60))));
  ok(leaks.every(x => !x), 'a foglalások azonosítói sehol nem mennek ki');
  await hold(60, []);

  ok((await fetch(`${BASE}/teszt-posta`)).status === 404 && (await fetch(`${BASE}/api/test-env/posta`)).status === 404, 'teszt postafiók az élő oldalon nincs');

  // --- a felületen ---
  const a = await page(b, null, 1280, 900);
  await a.goto(`${BASE}/pokemon/prerelease-debrecen`, { waitUntil: 'networkidle2', timeout: 240000 });
  const other = await page(b, null, 402, 874);
  await other.goto(`${BASE}/pokemon/prerelease-debrecen`, { waitUntil: 'networkidle2' });
  await col.updateOne({ name: 'Élő dátum' }, { $set: { max_players: 1 } });
  await a.bringToFront();
  await a.click(`[data-idopont="${ELO}"]`);
  await a.waitForSelector('[data-helytartas]', { timeout: 15000 }).catch(() => {});
  const left = Number(await a.$eval('[data-helytartas]', e => e.dataset.helytartas).catch(() => 0));
  ok(left > 50 && left <= 60 && /lefoglaltuk, amíg kitöltöd/.test(await a.$eval('[data-helytartas]', e => e.textContent)), `kijelöléskor látszik, hogy tartjuk a helyét (${left} mp)`);
  await a.screenshot({ path: `${SHOTS}prerelease-helytartas.jpg`, quality: 75 });
  await other.bringToFront();
  const sees = await within(other, (id) => /Az utolsó helyeket épp foglalják/.test(document.querySelector(`[data-idopont="${id}"]`)?.textContent || ''), ELO);
  ok(sees >= 0, `a másik látogató újratöltés nélkül látja, hogy épp foglalják (${sees} ms)`);
  await a.close({ runBeforeUnload: false });
  const freed = await within(other, (id) => /1 szabad hely/.test(document.querySelector(`[data-idopont="${id}"]`)?.textContent || ''), ELO);
  ok(freed >= 0, `ha bezárja az oldalt, a hely rögtön felszabadul (${freed} ms)`);

  // --- azonnali frissítés: jelentkező oldal, admin, naptár ---
  await col.updateOne({ name: 'Élő dátum' }, { $set: { max_players: 5 } });
  await wait(3500);
  await reg(80, ELO);
  const pub = await within(other, (id) => /Vezeték80 A\./.test(document.querySelector(`[data-lista="${id}"]`)?.textContent || ''), ELO);
  ok(pub >= 0 && pub < 8000, `jelentkezés után a neve magától megjelenik a jelentkező oldalon (${pub} ms)`);
  const ad = await page(b, tok, 1280, 900);
  await ad.goto(`${BASE}/admin/prerelease?varos=debrecen`, { waitUntil: 'networkidle2', timeout: 240000 });
  await ad.waitForSelector(`[data-pre-esemeny="${ELO}"]`, { timeout: 30000 });
  await wait(1500);
  await reg(81, ELO);
  const adm = await within(ad, (id) => /^2 \/ 5/.test((document.querySelector(`[data-pre-esemeny="${id}"] b + *, [data-pre-esemeny="${id}"]`)?.closest('li')?.innerText || '').split('\n').find(x => / \/ 5/.test(x)) || ''), ELO);
  ok(adm >= 0 && adm < 8000, `az admin oldalon is magától nő a létszám (${adm} ms)`);
  const r80 = await db.collection('registrations').findOne({ email: 'elo80@pelda.hu' });
  ok(await act('REMOVE_REGISTRATION', { registrationId: String(r80._id) }) === 200, 'az admin törli az egyik jelentkezőt');
  await other.bringToFront();
  const gone = await within(other, (id) => !/Vezeték80/.test(document.querySelector(`[data-lista="${id}"]`)?.textContent || '') && /Vezeték81/.test(document.querySelector(`[data-lista="${id}"]`)?.textContent || ''), ELO);
  ok(gone >= 0 && gone < 8000, `törlés után a jelentkező oldalról is eltűnik (${gone} ms)`);
  const cal = await page(guest, null, 1280, 900);
  await cal.goto(`${BASE}/naptar`, { waitUntil: 'networkidle2', timeout: 240000 });
  await cal.evaluate(() => { localStorage.setItem('tavern_selected_store', 'debrecen'); });
  await cal.reload({ waitUntil: 'networkidle2' });
  await wait(2500);
  const before = await cal.evaluate(() => performance.getEntriesByType('resource').filter(e => /public-data/.test(e.name)).length);
  ok(await act('EDIT_TOURNAMENT', { id: ELO, name: 'Átnevezett dátum' }) === 200, 'az admin átnevezi az eseményt');
  const calT = await within(cal, (k) => performance.getEntriesByType('resource').filter(e => /public-data/.test(e.name)).length > k, before);
  ok(calT >= 0 && calT < 10000, `a naptár magától lekéri a friss adatot (${calT} ms)`);
  await other.bringToFront();
  const renamed = await within(other, (id) => /Átnevezett dátum/.test(document.querySelector(`[data-idopont="${id}"]`)?.textContent || ''), ELO);
  ok(renamed >= 0, `a jelentkező oldalon is az új név látszik (${renamed} ms)`);
  console.log('  böngészőhibák:', [...other.errs, ...ad.errs, ...cal.errs].join(' | ') || 'nincs');
} finally {
  await b.close(); await guest.close(); await client.close(); summary();
}
