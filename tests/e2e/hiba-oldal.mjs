// A Tavern 404-es oldala (app/global-not-found.js): magyar, a Tavern kinézetével, linkekkel, és kérésenként készül, így a
// scriptjei megkapják a CSP nonce-át (az előre legyártott 404-es oldalon a böngésző letiltotta őket). A megszűnt webshop
// régi címei az előrendelésre (a naptár oldala a naptárra) visznek. Az oldaltérkép (/sitemap.xml) és a robots.txt.
import { openDb, browser, page, ok, summary, wait, SHOTS, BASE } from './lib.mjs';

const { client, db } = await openDb();
const pad = (n) => String(n).padStart(2, '0');
const day = (o) => { const d = new Date(); d.setDate(d.getDate() + o); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const future = String((await db.collection('tournaments').insertOne({ name: 'Térképes verseny', date: `${day(5)}T18:00`, category: 'Pokémon TCG', store: 'debrecen', max_players: 16, is_open: true })).insertedId);
const past = String((await db.collection('tournaments').insertOne({ name: 'Régi verseny', date: `${day(-5)}T18:00`, category: 'Pokémon TCG', store: 'debrecen', max_players: 16, is_open: false })).insertedId);

const b = await browser();
try {
  // --- 404 ---
  const r = await fetch(`${BASE}/nincs-ilyen-oldal-123`);
  const html = await r.text();
  const headerNonce = (r.headers.get('content-security-policy') || '').match(/'nonce-([^']+)'/)?.[1];
  const scripts = [...html.matchAll(/<script\b[^>]*>/g)].map(m => m[0]);
  ok(r.status === 404 && /data-nem-talalhato/.test(html) && /Ezt az oldalt nem találjuk/.test(html), `a 404-es oldal magyar, Tavernes (${r.status})`);
  ok(!!headerNonce && scripts.length > 0 && scripts.every(s => s.includes(`nonce="${headerNonce}"`)), `minden scriptje a kérés nonce-át kapja (${scripts.length} script)`);
  const p = await page(b, null, 402, 874);
  await p.goto(`${BASE}/nincs-ilyen-oldal-456`, { waitUntil: 'networkidle2', timeout: 240000 });
  const links = await p.$$eval('[data-nem-talalhato] nav a', as => as.map(a => ({ href: a.getAttribute('href'), h: a.getBoundingClientRect().height, text: a.textContent })));
  ok(links.map(l => l.href).join(',') === '/naptar,/elorendeles,/' && links.every(l => l.h >= 44), `Naptár, Előrendelés, Főoldal gomb, legalább 44 px (${links.map(l => l.text).join(', ')})`);
  ok((await p.evaluate(() => document.documentElement.scrollWidth)) === 402, 'telefonon nincs vízszintes görgetés');
  ok(/Nem található/.test(await p.title()), `a lap címe: ${await p.title()}`);
  await p.screenshot({ path: `${SHOTS}hiba-oldal-telefon.jpg`, quality: 60 });
  await wait(300);
  ok(p.errs.length === 0, `nincs böngészőhiba / CSP-sértés (${p.errs.join(' | ') || 'nincs'})`);

  // --- a ligák kikerültek az „árnyékból” (2026-12-01): gomb a naptár fejlécében, a ligaoldal indexelhető ---
  const cal = await page(b, null, 402, 874);
  await cal.evaluateOnNewDocument(() => { try { localStorage.setItem('tavern_selected_store', 'debrecen'); } catch { /* */ } });
  await cal.goto(`${BASE}/naptar`, { waitUntil: 'networkidle2' });
  await cal.waitForSelector('[data-ligak-link]', { timeout: 30000 }).catch(() => {});
  const lg = await cal.$eval('[data-ligak-link]', a => ({ href: a.getAttribute('href'), h: a.getBoundingClientRect().height, right: innerWidth - a.getBoundingClientRect().right })).catch(() => null);
  ok(lg?.href === '/liga' && lg.h >= 44 && lg.right < 40, `„Ligák” gomb a naptár fejlécében, jobbra (${JSON.stringify(lg)})`);
  ok((await cal.evaluate(() => document.documentElement.scrollWidth)) === 402, 'a gombbal sincs vízszintes görgetés telefonon');
  await cal.screenshot({ path: `${SHOTS}naptar-ligak-gomb.jpg`, quality: 60, clip: { x: 0, y: 0, width: 402, height: 300 } });
  const emb = await (await fetch(`${BASE}/embed?store=debrecen`)).text();
  ok(!/data-ligak-link/.test(emb), 'a beágyazott naptárban nincs');
  const ligaHtml = await (await fetch(`${BASE}/liga`)).text();
  ok(!/<meta name="robots" content="noindex/.test(ligaHtml), 'a ligaoldal indexelhető (nincs noindex)');

  // --- a megszűnt webshop régi címei ---
  for (const [from, to] of [['/page/naptar', '/naptar'], ['/category/pokemon-tcg', '/elorendeles'], ['/category/one-piece-tcg/1/stock', '/elorendeles'], ['/page/r%C3%B3lunk', '/elorendeles'], ['/page/offers', '/elorendeles'], ['/product/etb-123', '/elorendeles'], ['/cart', '/elorendeles']]) {
    const res = await fetch(`${BASE}${from}`, { redirect: 'manual' });
    ok(res.status === 307 && new URL(res.headers.get('location'), BASE).pathname === to, `régi webshop: ${decodeURIComponent(from)} → ${to} (${res.status})`);
  }

  // --- oldaltérkép és robots.txt ---
  const sm = await (await fetch(`${BASE}/sitemap.xml`)).text();
  ok(/<loc>[^<]*\/naptar<\/loc>/.test(sm) && /<loc>[^<]*\/elorendeles<\/loc>/.test(sm) && sm.includes(`/esemeny/${future}`) && !sm.includes(`/esemeny/${past}`) && !/\/admin|\/api\//.test(sm) && /<loc>[^<]*\/liga<\/loc>/.test(sm), 'az oldaltérképben a főbb oldalak, a ligák és a közelgő esemény (a régi, az admin és az API nem)');
  const rb = await (await fetch(`${BASE}/robots.txt`)).text();
  ok(/Sitemap: .*\/sitemap\.xml/.test(rb) && /Disallow: \/api\//.test(rb) && /Disallow: \/admin/.test(rb) && !/Disallow: \/liga/.test(rb), 'robots.txt: az oldaltérkép, az API és az admin tiltva, a ligák nem');
} finally {
  await b.close(); await client.close(); summary();
}
