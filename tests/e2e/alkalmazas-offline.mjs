// A service worker (app/sw.js) éles builden: mentett oldalak internet nélkül, 3 mp-es időkorlát, friss adat az API-ból,
// az /offline oldal, és hogy az admin, a paraméteres oldalak és a többi API soha nem kerül a tárolóba.
import { openDb, browser, page, ok, summary, wait, SHOTS, BASE } from './lib.mjs';

const { client, db } = await openDb();
const d = new Date(); d.setDate(d.getDate() + 3);
const ev = (name) => ({ name, date: `${d.toLocaleDateString('sv-SE')}T18:00`, category: 'Pokémon TCG', store: 'debrecen', max_players: 16, current_players: 3, is_open: true });
const id = String((await db.collection('tournaments').insertOne(ev('Offline verseny'))).insertedId);
const b = await browser();
const p = await page(b, null, 402, 874);
await p.evaluateOnNewDocument(() => { try { localStorage.setItem('tavern_selected_store', 'debrecen'); localStorage.setItem('tavern-naptar-nezet', 'list'); } catch { /* nincs tárhely */ } });
const go = (path, opts = {}) => p.goto(`${BASE}${path}`, { waitUntil: 'networkidle2', timeout: 60000, ...opts });
const text = () => p.evaluate(() => document.body.innerText);
const stored = () => p.evaluate(async () => { const out = {}; for (const n of await caches.keys()) out[n] = (await (await caches.open(n)).keys()).map(r => r.url.replace(location.origin, '')); return out; });

// a service worker kéréseinek hálózata (a lapétól külön kapcsolható)
let sw;
const network = async ({ offline = false, latency = 0 }) => {
  const opts = { offline, latency, downloadThroughput: -1, uploadThroughput: -1 };
  await sw.send('Network.emulateNetworkConditions', opts);
  await p.setOfflineMode(offline);
};
try {
  await go('/naptar');
  const reg = await p.evaluate(async () => { const r = await navigator.serviceWorker.ready; return { scope: r.scope, script: r.active.scriptURL }; });
  ok(reg.scope === `${BASE}/` && reg.script === `${BASE}/serwist/sw.js`, 'éles builden a service worker fut');
  await p.waitForFunction(() => !!navigator.serviceWorker.controller, { timeout: 10000 });
  sw = await (await b.waitForTarget(t => t.type() === 'service_worker' && /serwist/.test(t.url()), { timeout: 10000 })).createCDPSession();
  await sw.send('Network.enable');

  const css = async (path) => { const html = await (await fetch(`${BASE}${path}`)).text(); return (await Promise.all([...new Set([...html.matchAll(/href="(\/_next\/static\/[^"]+\.css[^"]*)"/g)].map(m => m[1]))].map(async u => (await fetch(`${BASE}${u}`)).text()))).join('\n'); };
  const homeCss = /_bookingScene\b/;
  ok(homeCss.test(await css('/')) && !homeCss.test(await css('/naptar')), 'a naptár nem tölti le a főoldal stíluslapját');

  const h = async (path) => { const r = await fetch(`${BASE}${path}`); return { status: r.status, cc: r.headers.get('cache-control'), allowed: r.headers.get('service-worker-allowed'), type: r.headers.get('content-type'), csp: r.headers.get('content-security-policy'), nosniff: r.headers.get('x-content-type-options') }; };
  const swh = await h('/serwist/sw.js'), adm = await h('/admin-sw.js'), man = await h('/tavern.webmanifest');
  ok(swh.status === 200 && swh.cc === 'no-cache, no-store, must-revalidate' && swh.allowed === '/' && /javascript/.test(swh.type) && /default-src 'self'/.test(swh.csp) && swh.nosniff === 'nosniff', `a service worker fejlécei (${JSON.stringify(swh)})`);
  ok(adm.cc === 'no-cache, no-store, must-revalidate' && !adm.allowed, 'az admin service workere sem ragad be');
  ok(man.status === 200 && /manifest\+json/.test(man.type), `a manifest típusa (${man.type})`);

  // --- mi kerül a tárolóba ---
  await go('/naptar');
  await go('/elorendeles');
  await go(`/esemeny/${id}`);
  await go('/');
  await go('/leiratkozas?token=titkos-token-titkos-token');
  await go('/elorendeles?fizetes=kesz');
  await go('/admin');
  await go('/naptar');
  await wait(1000);
  const c = await stored();
  const pages = c['tavern-oldalak'] || [];
  ok(['/naptar', '/elorendeles', `/esemeny/${id}`, '/'].every(x => pages.includes(x)), `a megnyitott oldalak mentve (${pages.join(', ')})`);
  ok(!Object.values(c).flat().some(u => /admin(?!-)|token|fizetes|leiratkozas/.test(u)), 'az admin és a paraméteres oldalak nincsenek mentve');
  const api = Object.entries(c).flatMap(([n, l]) => l.filter(u => u.startsWith('/api/')).map(u => `${n}:${u}`));
  ok(api.join() === 'tavern-naptar-adat:/api/public-data', `az API-ból csak a nyilvános naptár adata (${api.join()})`);
  ok((c['tavern-build'] || []).length > 5 && c['tavern-build'].every(u => u.startsWith('/_next/static/')), `a JS, CSS és betűk tárolva (${c['tavern-build']?.length})`);
  ok(Object.entries(c).some(([n, l]) => /precache/.test(n) && l.some(u => u.startsWith('/offline'))), 'az /offline oldal előre letöltve');

  // --- interneten mindig a friss adat ---
  await db.collection('tournaments').insertOne(ev('Frissen kiírt verseny'));
  // a szerver saját gyorsítótárát (lib/publicCache.js) egy valódi jelentkezés frissíti
  const join = await fetch(`${BASE}/api/actions`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ actionType: 'JOIN_TOURNAMENT', payload: { tournamentId: id, username: 'offline', name: 'Offline Olga', email: 'olga@pelda.hu' } }) });
  ok(join.status === 200, 'egy jelentkezés beérkezik');
  await go('/naptar');
  ok(/Frissen kiírt verseny/.test(await text()), 'a naptár interneten a friss adatot mutatja');

  // --- internet nélkül ---
  await network({ offline: true });
  await go('/naptar', { waitUntil: 'load' });
  await p.waitForFunction(() => /Offline verseny/.test(document.body.innerText), { timeout: 15000 }).catch(() => {});
  ok(/Offline verseny/.test(await text()) && /Frissen kiírt verseny/.test(await text()), 'internet nélkül a naptár az utoljára látott eseményekkel nyílik');
  ok(!!(await p.$('[data-nincs-kapcsolat]')), 'és jelzi, hogy mentett adat látszik');
  await wait(1500);
  await p.screenshot({ path: `${SHOTS}offline-naptar.jpg`, quality: 70 });
  await go(`/esemeny/${id}`, { waitUntil: 'load' });
  ok(/Offline verseny/.test(await text()), 'a korábban megnyitott esemény is betölt');
  await go('/impresszum', { waitUntil: 'load' });
  ok(!!(await p.$('[data-nincs-internet]')) && (await p.$eval('[data-nincs-internet] img', i => i.naturalWidth)) > 0, 'ami nincs mentve, ott az offline oldal jelenik meg, a logóval');
  ok(new URL(p.url()).pathname === '/impresszum', 'a cím megmarad, így az „Újra” ugyanazt tölti');
  await p.screenshot({ path: `${SHOTS}offline-oldal.jpg`, quality: 70 });
  await go('/elorendeles?fizetes=kesz', { waitUntil: 'load' });
  ok(!!(await p.$('[data-nincs-internet]')), 'paraméteres oldal helyett sem mentett példány jön');
  const apiOff = await p.evaluate(() => fetch('/api/live').then(() => 'válasz', () => 'hiba'));
  ok(apiOff === 'hiba', 'a többi API internet nélkül hibát ad, nem régi adatot');
  await go('/impresszum', { waitUntil: 'load' });
  await network({});
  await Promise.all([p.waitForNavigation({ waitUntil: 'load', timeout: 30000 }), p.click('[data-nincs-internet] a.fo')]);
  ok(!(await p.$('[data-nincs-internet]')), 'ha visszajön az internet, az „Újra” betölti');

  // --- 3 mp-es időkorlát: lassú hálózaton a mentett oldal jön ---
  await network({ latency: 9000 });
  await p.evaluate(async () => { const r = await navigator.serviceWorker.ready; await r.navigationPreload.disable(); });
  const t0 = Date.now();
  await go('/elorendeles', { waitUntil: 'domcontentloaded' });
  const ms = Date.now() - t0;
  ok(ms > 2500 && ms < 7000, `lassú hálózaton kb. 3 mp után a mentett oldal jön (${ms} ms)`);
  await network({});

  // --- oldalon belüli váltás után is mentve van ---
  await p.evaluate(async () => { const r = await navigator.serviceWorker.ready; await r.navigationPreload.enable(); });
  await go('/naptar');
  await p.click('[data-ligak-link]');
  await p.waitForFunction(() => location.pathname === '/liga', { timeout: 20000 });
  await wait(2500);
  ok((await stored())['tavern-oldalak'].includes('/liga'), 'a linkre kattintva megnyitott oldal is mentve van');
  ok(p.errs.length === 0, `nincs böngészőhiba (${p.errs.join(' | ') || 'nincs'})`);
} finally {
  await b.close();
  await client.close();
}
summary();
