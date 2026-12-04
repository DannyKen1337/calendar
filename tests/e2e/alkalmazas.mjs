// A nyilvános oldal alkalmazásként (PWA): manifest és ikonok, fejlesztéskor nincs service worker,
// a „Tavern a telefonodra” gomb (iPhone, Android, Facebook böngészője, gép), a telepített alkalmazás linkjei; az admin külön marad.
import { openDb, browser, page, ok, summary, wait, SHOTS, BASE } from './lib.mjs';

const { client, db } = await openDb();
const inDays = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('sv-SE'); };
const evId = String((await db.collection('tournaments').insertOne({ name: 'Érintés verseny', date: `${inDays(3)}T18:00`, category: 'Pokémon TCG', store: 'debrecen', max_players: 16, current_players: 0, is_open: true })).insertedId);
await db.collection('tournaments').insertOne({ name: 'Érintés prerelease', date: `${inDays(5)}T10:30`, category: 'Pokémon TCG', store: 'debrecen', eventType: 'prerelease', max_players: 16, current_players: 0, is_open: true });
await db.collection('preorder_products').insertOne({ name: 'Érintés doboz', category: 'Pokémon TCG', perPersonLimit: 0, isOpen: true, createdAt: new Date() });
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1';
const ANDROID = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36';
const b = await browser();
const go = (p, path) => p.goto(`${BASE}${path}`, { waitUntil: 'networkidle2', timeout: 240000 });
const naptar = async (p) => { await p.evaluateOnNewDocument(() => { try { localStorage.setItem('tavern_selected_store', 'debrecen'); } catch { /* nincs tárhely */ } }); await go(p, '/naptar'); await p.waitForSelector('[data-uj-naptar]', { timeout: 60000 }); };
try {
  // --- manifest és ikonok ---
  const m = await (await fetch(`${BASE}/tavern.webmanifest`)).json();
  const icons = await Promise.all(m.icons.map(async i => (await fetch(`${BASE}${i.src}`)).headers.get('content-type')));
  ok(m.name === 'Tavern' && m.short_name === 'Tavern Klub' && m.start_url === '/' && m.id === '/' && m.scope === '/' && m.display === 'standalone' && icons.every(t => t === 'image/png') && m.icons.some(i => i.purpose === 'maskable'), 'a manifest és az ikonok elérhetők');
  const links = await Promise.all(m.shortcuts.map(async x => (await fetch(`${BASE}${x.url}`)).status));
  ok(links.every(x => x === 200), `a gyorslinkek élnek (${links.join(', ')})`);

  // --- iPhone ---
  const p = await page(b, null, 402, 874);
  await p.setUserAgent(IPHONE);
  await go(p, '/');
  const head = await p.evaluate(() => ({ manifest: document.querySelector('link[rel=manifest]')?.getAttribute('href'), apple: document.querySelector('link[rel=apple-touch-icon]')?.getAttribute('href'), color: document.querySelector('meta[name=theme-color]')?.content, fav: !!document.querySelector('link[rel=icon]'), vp: document.querySelector('meta[name=viewport]')?.content, capable: document.querySelector('meta[name=apple-mobile-web-app-capable]')?.content, bar: document.querySelector('meta[name=apple-mobile-web-app-status-bar-style]')?.content, name: document.querySelector('meta[name=apple-mobile-web-app-title]')?.content }));
  ok(/^\/tavern\.webmanifest/.test(head.manifest) && /tavern-icon-180/.test(head.apple) && /^#0f0/.test(head.color) && head.fav && head.capable === 'yes' && head.bar === 'black' && head.name === 'Tavern Klub' && /width=device-width/.test(head.vp), `a főoldal telepíthető (${JSON.stringify(head)})`);
  await p.waitForSelector('footer [data-telepites]', { timeout: 20000 }).catch(() => {});
  ok(!!(await p.$('footer [data-telepites]')), 'a főoldal láblécében ott a „Tavern a telefonodra” gomb');
  ok(await p.$eval('footer [data-telepites]', e => e.getBoundingClientRect().height >= 44 && getComputedStyle(e).borderTopWidth === '1px'), 'a weboldalon is gombnak látszik');
  await p.$eval('footer [data-telepites]', e => e.scrollIntoView({ block: 'center' }));
  await wait(800);
  await p.screenshot({ path: `${SHOTS}alkalmazas-fooldal.jpg`, quality: 70 });
  await naptar(p);
  const cal = await (await fetch(`${BASE}/naptar.webmanifest`)).json();
  const calHead = await p.evaluate(() => ({ m: document.querySelector('link[rel=manifest]').getAttribute('href'), i: document.querySelector('link[rel=apple-touch-icon]').getAttribute('href'), t: document.querySelector('meta[name=apple-mobile-web-app-title]').content }));
  const calIcons = await Promise.all(cal.icons.map(async i => (await fetch(`${BASE}${i.src}`)).status));
  ok(cal.id === '/naptar' && cal.start_url === '/naptar' && cal.name === 'Tavern Naptár' && calIcons.every(x => x === 200) && calHead.m === '/naptar.webmanifest' && calHead.i === '/naptar-icon-180.png' && calHead.t === 'Tavern Naptár', `a naptár külön alkalmazás, saját névvel és ikonnal (${JSON.stringify(calHead)})`);
  await p.waitForSelector('[data-telepites]', { timeout: 20000 }).catch(() => {});
  await p.$eval('[data-telepites]', e => e.scrollIntoView({ block: 'center' }));
  await wait(500);
  await p.screenshot({ path: `${SHOTS}alkalmazas-naptar.jpg`, quality: 70 });
  await p.click('[data-telepites]');
  await wait(400);
  const dlg = await p.$eval('dialog[open]', e => ({ text: e.textContent, r: e.getBoundingClientRect().toJSON(), btn: e.querySelector('button').getBoundingClientRect().height })).catch(() => null);
  ok(/Megosztás/.test(dlg?.text) && /Főképernyőhöz adás/.test(dlg?.text) && dlg.r.left >= 0 && dlg.r.right <= 402 && dlg.btn >= 44, 'iPhone-on a lépések jelennek meg, elférnek a képernyőn');
  await p.screenshot({ path: `${SHOTS}alkalmazas-iphone.jpg`, quality: 70 });
  await p.click('dialog[open] button');
  ok(!(await p.$('dialog[open]')), 'a „Rendben” bezárja');
  ok((await p.evaluate(() => document.documentElement.scrollWidth)) === 402, 'telefonon nincs vízszintes görgetés');

  // --- fejlesztéskor nincs service worker (a működése: alkalmazas-offline), a korábban bent maradt is kikerül ---
  ok((await p.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length)) === 0, 'fejlesztői módban nincs service worker');
  await p.evaluate(async () => { const r = await navigator.serviceWorker.register('/admin-sw.js', { scope: '/' }).catch(() => null); return !!r; });
  await go(p, '/liga');
  await p.waitForFunction(async () => (await navigator.serviceWorker.getRegistrations()).length === 0, { timeout: 10000 }).catch(() => {});
  ok((await p.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length)) === 0, 'a korábban bent maradt is kikerül');
  const off = await fetch(`${BASE}/offline`);
  ok(off.status === 200 && /Nincs internet/.test(await off.text()), 'az /offline oldal elérhető');
  await p.setOfflineMode(true);
  await p.waitForSelector('[data-nincs-kapcsolat]', { timeout: 5000 }).catch(() => {});
  ok(!!(await p.$('[data-nincs-kapcsolat]')), 'ha elmegy az internet, jelzi, hogy mentett adat látszik');
  await p.setOfflineMode(false);
  await p.waitForFunction(() => !document.querySelector('[data-nincs-kapcsolat]'), { timeout: 5000 }).catch(() => {});
  ok(!(await p.$('[data-nincs-kapcsolat]')), 'ha visszajön, a jelzés eltűnik');
  ok(p.errs.length === 0, `nincs böngészőhiba (${p.errs.join(' | ') || 'nincs'})`);

  // --- Android: a Chrome telepítő ablaka; ha nincs, leírás ---
  const a = await page(b, null, 402, 874);
  await a.setUserAgent(ANDROID);
  await naptar(a);
  await a.waitForSelector('[data-telepites]', { timeout: 20000 });
  await a.evaluate(() => { const e = new Event('beforeinstallprompt', { cancelable: true }); e.prompt = async () => { window.__kerte = (window.__kerte || 0) + 1; }; window.dispatchEvent(e); window.__elnyomva = e.defaultPrevented; });
  await a.click('[data-telepites]');
  await wait(300);
  ok((await a.evaluate(() => window.__kerte === 1 && window.__elnyomva)) && !(await a.$('dialog[open]')), 'Androidon a gomb a telepítő ablakot nyitja');
  await a.click('[data-telepites]');
  await wait(300);
  ok(/kezdőképernyőhöz/.test(await a.$eval('dialog[open]', e => e.textContent).catch(() => '')), 'ha a böngésző nem ad telepítő ablakot, a lépések látszanak');
  await a.click('dialog[open] button');
  await a.evaluate(() => window.dispatchEvent(new Event('appinstalled')));
  await wait(200);
  ok(!(await a.$('[data-telepites]')), 'telepítés után a gomb eltűnik');
  await a.close();

  // --- a Facebook saját böngészője ---
  const f = await page(b, null, 402, 874);
  await f.setUserAgent(`${IPHONE} [FBAN/FBIOS;FBAV/500.0]`);
  await naptar(f);
  await f.waitForSelector('[data-telepites]', { timeout: 20000 });
  await f.click('[data-telepites]');
  await wait(300);
  ok(/Megnyitás böngészőben/.test(await f.$eval('dialog[open]', e => e.textContent).catch(() => '')), 'a Facebookból nyitva előbb böngészőbe küld');
  await f.close();

  // --- a telepített alkalmazásban linkek vannak a gomb helyén ---
  const t = await page(b, null, 402, 874);
  await t.setUserAgent(IPHONE);
  await t.evaluateOnNewDocument(() => Object.defineProperty(Navigator.prototype, 'standalone', { get: () => true, configurable: true }));
  await naptar(t);
  await t.waitForSelector('[data-app-sav]', { timeout: 20000 });
  const tabs = await t.$$eval('[data-app-sav] a', as => as.map(x => ({ href: x.getAttribute('href'), on: x.hasAttribute('aria-current'), h: x.offsetHeight, w: x.offsetWidth, cut: x.querySelector('span').scrollWidth > x.offsetWidth })));
  ok(tabs.map(x => x.href).join(',') === '/,/naptar,/elorendeles,/liga,/galeria' && tabs.filter(x => x.on).map(x => x.href).join() === '/naptar' && tabs.every(x => x.h >= 44 && x.w >= 44 && !x.cut) && !(await t.$('[data-telepites]')), `az alkalmazásban alsó menüsáv, a naptár kiemelve (${JSON.stringify(tabs[2])})`);
  await wait(1500);
  await t.screenshot({ path: `${SHOTS}alkalmazas-sav-naptar.jpg`, quality: 70 });
  // minden fül a saját oldalát nyitja, ott is ott a sáv, és az oldal alja a sáv fölé görgethető
  for (const [href, name] of [['/', 'fooldal'], ['/elorendeles', 'elorendeles'], ['/liga', 'liga'], ['/galeria', 'galeria'], ['/naptar', 'naptar']]) {
    await t.evaluate((x) => document.querySelector(`[data-app-sav] a[href="${x}"]`).click(), href);
    await t.waitForFunction((x) => location.pathname === x && document.querySelector(`[data-app-sav] a[href="${x}"][aria-current]`), { timeout: 60000 }, href);
    await wait(700);
    await t.evaluate(() => scrollTo(0, document.documentElement.scrollHeight)); await wait(500);
    const gap = await t.evaluate(() => { const bar = document.querySelector('[data-app-sav]').getBoundingClientRect(); const last = [...document.querySelectorAll('main, footer, section, [data-app-utolso]')].filter(e => e.offsetHeight).map(e => e.getBoundingClientRect().bottom); return { bar: Math.round(bar.top), bottom: Math.round(Math.max(...last)), atEnd: Math.abs(bar.bottom - innerHeight) < 1, sw: document.documentElement.scrollWidth }; });
    ok(gap.atEnd && gap.bottom <= gap.bar + 1 && gap.sw === 402, `${name}: a sáv alul van, és nem takar ki semmit (${JSON.stringify(gap)})`);
  }
  // az esemény ragadós Csatlakozom gombja a sáv fölött van
  await go(t, `/esemeny/${evId}`); await t.waitForSelector('[data-app-sav]'); await wait(500);
  const cta = await t.evaluate(() => { const bar = document.querySelector('[data-app-sav]').getBoundingClientRect().top; const btn = [...document.querySelectorAll('main button, main a')].find(x => /Csatlakozom|Jelentkez/.test(x.textContent))?.getBoundingClientRect(); return { bar, bottom: btn?.bottom }; });
  const stick = await t.evaluate(() => { const btn = [...document.querySelectorAll('main button, main a')].find(q => /Jelentkez/.test(q.textContent)); const row = btn.parentElement.getBoundingClientRect(), bar = document.querySelector('[data-app-sav]').getBoundingClientRect().top; const prev = btn.parentElement.previousElementSibling.getBoundingClientRect(); return { row: Math.round(row.bottom), bar: Math.round(bar), over: Math.round(prev.bottom - row.top), page: Math.round(document.documentElement.scrollHeight - innerHeight) }; });
  ok(stick.page > 4 || stick.over <= 0, `a gombsor nem csúszik az adatokra (${JSON.stringify(stick)})`);
  ok(cta.bottom > 0 && cta.bottom <= cta.bar, `az esemény jelentkezés gombját nem takarja (${JSON.stringify(cta)})`);
  await t.screenshot({ path: `${SHOTS}alkalmazas-sav-esemeny.jpg`, quality: 70 });
  // a főoldalon nyíló naptárablak a sávot is eltakarja, és abban nincs második sáv
  await go(t, '/'); await t.waitForSelector('[data-app-sav]'); await wait(500);
  await t.evaluate(() => [...document.querySelectorAll('header [data-cal]')].find(e => e.getClientRects().length).click()); await wait(3000);
  const inner = await Promise.all(t.frames().filter(x => x !== t.mainFrame()).map(x => x.$('[data-app-sav]').then(Boolean, () => false)));
  const top = await t.evaluate(() => document.elementFromPoint(201, innerHeight - 30)?.closest('[data-app-sav]') === null);
  ok(inner.length > 0 && !inner.some(Boolean) && top, 'a naptárablak a sáv fölött nyílik, benne nincs második sáv');
  // sokáig a háttérben volt: visszatéréskor friss oldal
  await go(t, '/liga'); await t.waitForSelector('[data-app-sav]'); await wait(300);
  await t.evaluate(() => { window.__regi = true; let st = 'hidden'; Object.defineProperty(document, 'visibilityState', { get: () => st, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); const n = Date.now; Date.now = () => n() + 31 * 60 * 1000; st = 'visible'; setTimeout(() => document.dispatchEvent(new Event('visibilitychange')), 50); });
  await wait(2500);
  ok(!(await t.evaluate(() => window.__regi)), '30 percnél hosszabb szünet után magától frissül');
  await t.close();

  // --- telepítő banner ---
  const banner = async (ua, path, { w = 402, h = 874, standalone = false } = {}) => {
    const ctx2 = await b.createBrowserContext();
    const x = await ctx2.newPage();
    x.errs = []; x.on('pageerror', e => x.errs.push(e.message));
    await x.setViewport({ width: w, height: h, isMobile: true, hasTouch: true });
    await x.setUserAgent(ua);
    await x.evaluateOnNewDocument((sa) => { try { sessionStorage.setItem('tavern-tolto', '1'); localStorage.setItem('tavern_selected_store', 'debrecen'); } catch { /* nincs tárhely */ } if (sa) Object.defineProperty(Navigator.prototype, 'standalone', { get: () => true, configurable: true }); }, standalone);
    await go(x, path);
    return { x, ctx2, seen: () => x.waitForSelector('[data-telepito-banner]', { timeout: 8000 }).then(() => true, () => false) };
  };
  let t1 = await banner(IPHONE, '/naptar');
  ok(await t1.seen() && /Nyomd meg a\s+Megosztás ikont, majd a\s+Főképernyőhöz adás gombot/.test(await t1.x.$eval('[data-telepito-banner]', e => e.innerText.replace(/\s+/g, ' '))) && (await t1.x.$$('[data-telepito-banner] span svg')).length === 2, 'iPhone-on a naptárban megjelenik az útmutató a két ikonnal');
  await wait(400);
  const size = await t1.x.evaluate(() => { const r = document.querySelector('[data-telepito-banner]').getBoundingClientRect(); const c = document.querySelector('[data-telepito-banner] button[aria-label]').getBoundingClientRect(); return { h: r.height, left: r.left, right: r.right, bottom: r.bottom, c: Math.min(c.width, c.height), sw: document.documentElement.scrollWidth }; });
  ok(size.h <= 112 && size.left >= 0 && size.right <= 402 && size.bottom <= 874 && size.c >= 44 && size.sw === 402, `kicsi, elfér, a bezárás gomb 44 px (${JSON.stringify(size)})`);
  await t1.x.screenshot({ path: `${SHOTS}banner-iphone.jpg`, quality: 70 });
  await t1.x.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await wait(400);
  ok(await t1.x.evaluate(() => document.querySelector('[data-telepites]').getBoundingClientRect().bottom <= document.querySelector('[data-telepito-banner]').getBoundingClientRect().top), 'az oldal aljára görgetve a tartalom a banner fölött van');
  await t1.x.click('[data-telepito-banner] button[aria-label="Bezárás"]');
  ok(!(await t1.x.$('[data-telepito-banner]')) && !!(await t1.x.$('[data-telepites]')), 'bezárható; a naptár alján a gomb megmarad');
  await t1.x.reload({ waitUntil: 'networkidle2' });
  ok(!(await t1.seen()), 'bezárás után újratöltve sem jelenik meg');
  await t1.x.evaluate(() => localStorage.setItem('tavern-telepites-bezarva', String(Date.now() - 31 * 24 * 3600 * 1000)));
  await t1.x.reload({ waitUntil: 'networkidle2' });
  ok(await t1.seen(), '31 nap után újra megjelenik');
  ok(t1.x.errs.length === 0, `nincs böngészőhiba (${t1.x.errs.join(' | ') || 'nincs'})`);
  await t1.ctx2.close();

  t1 = await banner(IPHONE, '/');
  ok(!(await t1.seen()), 'a főoldal nyitóképén nem jelenik meg');
  await t1.x.evaluate(() => window.scrollTo(0, window.innerHeight * 0.2));
  ok(await t1.seen(), 'a főoldalon az első görgetés után megjelenik');
  ok(await t1.x.evaluate(() => { const top = document.querySelector('[data-telepito-banner]').getBoundingClientRect().top; return [...document.querySelectorAll('main a, main button, section a, section button')].filter(e => e.getClientRects().length && /A heti program/.test(e.textContent)).every(e => e.getBoundingClientRect().bottom <= top); }), 'a nyitókép alsó gombját nem takarja');
  ok(/sans-serif/.test(await t1.x.$eval('[data-telepito-banner]', e => getComputedStyle(e).fontFamily)), 'a főoldalon is az oldal betűtípusát kapja');
  await wait(600);
  await t1.x.screenshot({ path: `${SHOTS}banner-fooldal.jpg`, quality: 70 });
  await t1.ctx2.close();

  t1 = await banner(ANDROID, '/naptar');
  await t1.x.evaluate(() => { const e = new Event('beforeinstallprompt', { cancelable: true }); e.prompt = async () => { window.__kerte = (window.__kerte || 0) + 1; return { outcome: 'dismissed' }; }; window.dispatchEvent(e); });
  ok(await t1.seen() && /Telepítés appként/.test(await t1.x.$eval('[data-telepito-banner="android"]', e => e.innerText)), 'Androidon „Telepítés appként” gomb');
  await wait(400);
  await t1.x.screenshot({ path: `${SHOTS}banner-android.jpg`, quality: 70 });
  await t1.x.evaluate(() => [...document.querySelectorAll('[data-telepito-banner] button')].find(x => /Telepítés/.test(x.textContent)).click());
  await wait(400);
  ok(await t1.x.evaluate(() => window.__kerte === 1 && !document.querySelector('[data-telepito-banner]') && !!localStorage.getItem('tavern-telepites-bezarva')), 'a telepítő ablakot nyitja; ha elutasítja, 30 napig nem jön elő');
  await t1.ctx2.close();

  for (const [label, ua, path, o] of [['az alkalmazásban', IPHONE, '/naptar', { standalone: true }], ['űrlapos oldalon', IPHONE, '/elorendeles'], ['gépen', await b.userAgent(), '/naptar', { w: 1280, h: 900 }]]) {
    t1 = await banner(ua, path, o);
    ok(!(await t1.seen()), `nincs banner ${label}`);
    await t1.ctx2.close();
  }

  // --- érintés: nincs véletlen kijelölés, dupla koppintásos nagyítás, és a mezőre koppintva sem nagyít az iPhone (16 px) ---
  const tp = await banner(IPHONE, '/naptar');
  ok(/viewport-fit=cover/.test(await tp.x.$eval('meta[name=viewport]', e => e.content)), 'a kijelző teljes felülete (viewport-fit=cover)');
  for (const path of ['/', '/naptar', `/esemeny/${evId}`, `/jelentkezes/${evId}`, '/elorendeles', '/asztalfoglalas', '/pokemon/prerelease-debrecen', '/hirek', '/galeria', '/liga']) {
    await go(tp.x, path);
    const r = await tp.x.evaluate(() => {
      const vis = (e) => e.getClientRects().length > 0;
      const name = (e) => `${e.tagName}.${String(e.className).slice(0, 30)}:${(e.textContent || e.name || e.placeholder || '').trim().slice(0, 20)}`;
      const tap = [...document.querySelectorAll('button, a')].filter(vis).filter(e => getComputedStyle(e).touchAction !== 'manipulation').map(name);
      const sel = [...document.querySelectorAll('button')].filter(vis).filter(e => getComputedStyle(e).userSelect !== 'none').map(name);
      const inputs = [...document.querySelectorAll('input:not([type=checkbox]):not([type=radio]):not([type=hidden]), select, textarea')].filter(vis).filter(e => parseFloat(getComputedStyle(e).fontSize) < 16).map(e => `${name(e)} ${getComputedStyle(e).fontSize}`);
      return { tap, sel, inputs, text: getComputedStyle(document.querySelector('p') || document.body).userSelect, w: document.documentElement.scrollWidth };
    });
    ok(!r.tap.length && !r.sel.length && r.text !== 'none' && r.w <= 402, `${path}: a gombok érintésre rendben, a szöveg kijelölhető (${[...r.tap, ...r.sel].slice(0, 4).join(' | ') || 'rendben'})`);
    ok(!r.inputs.length, `${path}: a mezők legalább 16 px-esek (${r.inputs.slice(0, 4).join(' | ') || 'rendben'})`);
  }
  // --- Dynamic Island és kezdőképernyő-csík: iPhone biztonsági sávok (59 / 34 px) ---
  const cdp = await tp.x.createCDPSession();
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 59, topMax: 59, bottom: 34, bottomMax: 34, left: 0, right: 0 } });
  await go(tp.x, '/naptar');
  const title = await tp.x.$eval('h1', e => e.getBoundingClientRect().top);
  await tp.seen();
  await wait(400);
  const bannerBottom = await tp.x.$eval('[data-telepito-banner]', e => e.getBoundingClientRect().bottom);
  ok(title >= 59 && bannerBottom <= 874 - 34, `a naptár címe és a banner a sávokon belül (${title}, ${bannerBottom})`);
  await tp.x.screenshot({ path: `${SHOTS}sav-naptar.jpg`, quality: 70 });
  await go(tp.x, '/');
  const nav = await tp.x.$$eval('header a, header button', es => Math.min(...es.filter(e => e.getClientRects().length).map(e => e.getBoundingClientRect().top)));
  ok(nav >= 59, `a főoldal menüje a Dynamic Island alatt (${nav})`);
  await tp.x.evaluate(() => [...document.querySelectorAll('header [data-cal]')].find(e => e.getClientRects().length).click());
  await wait(2500);
  await tp.x.screenshot({ path: `${SHOTS}sav-fooldal.jpg`, quality: 70 });
  const overlay = await tp.x.evaluate(() => { const f = document.querySelector('iframe[src*="naptar"], iframe[src*="embed"]'); if (!f || !f.getClientRects().length) return null; const r = f.getBoundingClientRect(); const bar = f.parentElement.previousElementSibling?.querySelector('button')?.getBoundingClientRect(); return { top: bar?.top ?? r.top, bottom: r.bottom }; });
  ok(!!overlay && overlay.top >= 59 && overlay.bottom <= 874 - 34, `a főoldalon megnyíló naptárablak a sávokon belül (${JSON.stringify(overlay)})`);
  await tp.ctx2.close();

  // --- gépen nincs gomb; az admin külön alkalmazás, oda nem kerül a nyilvános service worker ---
  const ctx = await b.createBrowserContext();
  const g = await ctx.newPage();
  await g.goto(`${BASE}/admin`, { waitUntil: 'networkidle2', timeout: 240000 });
  const adm = await g.evaluate(async () => ({ manifest: document.querySelector('link[rel=manifest]')?.getAttribute('href'), apple: document.querySelector('link[rel=apple-touch-icon]')?.getAttribute('href'), sw: (await navigator.serviceWorker.getRegistrations()).length }));
  ok(/^\/admin\.webmanifest/.test(adm.manifest) && /admin-icon-180/.test(adm.apple) && adm.sw === 0, `az admin a saját alkalmazása marad (${JSON.stringify(adm)})`);
  await g.goto(`${BASE}/`, { waitUntil: 'networkidle2', timeout: 240000 });
  ok(!(await g.$('[data-telepites]')), 'gépen nincs telepítés gomb');
  await ctx.close();
} finally {
  await b.close();
  await client.close();
}
summary();
