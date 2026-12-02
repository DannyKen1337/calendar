// Minden hivatkozás (2026-12-01, a felhasználó kérése): bejárja a nyilvános oldalakat (látogatóként) és az admin oldalakat
// (tulajdonosként), és minden belső linket, képet, scriptet, stílust, ikont és keretet lekér. Hiba: 400 fölötti válasz,
// sikertelen betöltés, be nem töltött kép, nem létező horgony (#…), JavaScript-hiba vagy konzolhiba az oldalon.
// A #top horgony elem nélkül is az oldal tetejére visz (HTML-szabvány). A külső linkeket nem kéri le (más oldala), csak azt nézi, hogy https / mailto / tel legyen.
// A bejárás a megtalált belső linkeken is továbbmegy (legfeljebb MAX oldal).
import { openDb, token, browser, page, ok, summary, wait, BASE } from './lib.mjs';

const MAX = 90;
const { client, db } = await openDb();
const pad = (n) => String(n).padStart(2, '0');
const day = (o) => { const d = new Date(); d.setDate(d.getDate() + o); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const owner = (await db.collection('users').insertOne({ username: 'LinkTulaj', email: 'lt@pelda.hu', password: 'x', role: 'owner', lastSeenChangelog: '9999' })).insertedId;
const evIds = (await db.collection('tournaments').insertMany([
  { name: 'Link Teszt Verseny', date: `${day(2)}T17:00`, category: 'Pokémon TCG', store: 'debrecen', max_players: 16, current_players: 1, is_open: true, description: 'Gyere el!', createdAt: new Date() },
  { name: 'Link Teszt Megjelenés', date: `${day(3)}T18:00`, category: 'One Piece Card Game', store: 'jatekceh', eventType: 'release', max_players: 30, current_players: 0, is_open: true, createdAt: new Date() },
  { name: 'Link Teszt Miskolc', date: `${day(4)}T16:00`, category: 'Riftbound', store: 'miskolc', max_players: 12, current_players: 0, is_open: true, createdAt: new Date() },
])).insertedIds;
await db.collection('registrations').insertOne({ tournamentId: String(evIds[0]), name: 'Jelentkező Jani', email: 'jani@pelda.hu', status: 'registered', createdAt: new Date() });
await db.collection('leagues').insertOne({ category: 'Pokémon TCG', name: 'Pokémon Liga', slug: 'pokemon-liga', published: { at: new Date(), rows: [{ playerId: 'p1', nickname: 'K. Levente', rank: 1, points: 30, delta: 0 }] }, createdAt: new Date() });
await db.collection('preorder_products').insertOne({ name: 'Link teszt doboz', category: 'Pokémon TCG', price: 19990, isOpen: true, createdAt: new Date() });
const postId = String((await db.collection('website_posts_live').insertOne({ title: 'Link teszt hír', text: 'Szombaton verseny!', date: new Date(), published: true, createdAt: new Date() })).insertedId);
const ownTok = await token(owner, 'LinkTulaj', 'owner');

const PUBLIC = ['/', '/hirek', `/hirek/${postId}`, '/galeria', '/naptar', '/naptar?nezet=lista', '/elorendeles', '/asztalfoglalas', '/liga', '/liga/pokemon-liga', '/pokemon/prerelease-debrecen', '/pokemon/prerelease-miskolc',
  `/esemeny/${evIds[0]}`, `/esemeny/${evIds[1]}`, `/jelentkezes/${evIds[0]}`, '/embed', '/aszf', '/adatkezeles', '/impresszum'];
const ADMIN = ['/admin', '/admin?lap=foglalasok', '/admin?lap=tovabbiak', '/admin/checkin', `/admin/checkin?id=${evIds[0]}`, '/admin/elorendeles', '/admin/felhasznalok',
  '/admin/generator', '/admin/jatekosok', '/admin/levelek', '/admin/liga', '/admin/prerelease', '/admin/rendszer', '/admin/statisztika', '/admin/telitettseg', '/admin/uzenetek',
  '/weblapteszt/admin', '/weblapteszt/elonezet'];
// amit nem jár be: kijelentkezés, leiratkozás (tokennel), a Next belső fájljai (azokat mint erőforrást kéri le)
const SKIP_PAGE = /^\/(api\/auth|leiratkozas|_next|_vercel)/;
const ASSET = /\.(png|jpe?g|webp|avif|gif|svg|ico|css|js|json|xml|txt|ics|pdf|woff2?)(\?|$)/i;
// a fejlesztői szerver saját zaja (nem az oldal hibája)
const NOISE = /Download the React DevTools|\[HMR\]|\[Fast Refresh\]|webpack-hmr|turbopack-hmr|__nextjs_original-stack-frame/;

const checked = new Map(); // url -> status
async function status(url) {
  if (!checked.has(url)) {
    checked.set(url, (async () => {
      try { const r = await fetch(url, { headers: { Cookie: `tavern_session=${ownTok}` } }); await r.arrayBuffer(); return r.status; } catch (e) { return `hiba: ${e.message}`; }
    })());
  }
  return checked.get(url);
}
const bad = (s) => typeof s !== 'number' || s >= 400;

async function crawl(b, cookie, seeds, label) {
  const queue = [...seeds];
  const seen = new Set(queue);
  const problems = [];
  const external = new Set();
  let pages = 0, links = 0, assets = 0;
  const p = await page(b, cookie, 1280, 900);
  const consoleErrs = [];
  const failed = [];
  p.on('console', m => { if (m.type() === 'error' && !NOISE.test(m.text()) && !/Failed to load resource/.test(m.text())) consoleErrs.push(m.text().slice(0, 200)); });
  p.on('requestfailed', r => { const u = r.url(); if (u.startsWith(BASE) && !/_rsc=|webpack-hmr|__nextjs/.test(u) && r.failure()?.errorText !== 'net::ERR_ABORTED') failed.push(`${u.replace(BASE, '')} (${r.failure()?.errorText})`); });
  p.on('response', r => { const u = r.url(); if (u.startsWith(BASE) && r.status() >= 400 && !/__nextjs/.test(u)) failed.push(`${u.replace(BASE, '')} (${r.status()})`); });
  while (queue.length && pages < MAX) {
    const path = queue.shift();
    consoleErrs.length = 0; failed.length = 0; p.errs.length = 0;
    let res;
    try { res = await p.goto(`${BASE}${path}`, { waitUntil: 'networkidle2', timeout: 240000 }); } catch (e) { problems.push(`${path}: nem töltött be (${e.message})`); continue; }
    pages++;
    if (!res || res.status() >= 400) problems.push(`${path}: ${res?.status()} válasz`);
    // a lusta képek is töltődjenek be: végiggörgetjük
    await p.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 700) { scrollTo(0, y); await new Promise(r => setTimeout(r, 60)); } scrollTo(0, 0); });
    await wait(600);
    const found = await p.evaluate(() => {
      const abs = (u) => { try { return new URL(u, location.href).href; } catch { return null; } };
      return {
        links: [...document.querySelectorAll('a[href]')].map(a => a.getAttribute('href')),
        imgs: [...document.querySelectorAll('img')].filter(i => i.getAttribute('src') || i.currentSrc).map(i => ({ src: abs(i.currentSrc || i.getAttribute('src')), done: i.complete, w: i.naturalWidth, lazy: i.loading === 'lazy', visible: !!i.offsetParent })),
        res: [...document.querySelectorAll('script[src], link[href][rel~="stylesheet"], link[href][rel~="icon"], link[href][rel="apple-touch-icon"], link[href][rel="manifest"], iframe[src], source[srcset]')]
          .map(e => abs(e.getAttribute('src') || e.getAttribute('href') || (e.getAttribute('srcset') || '').split(/[ ,]/)[0])).filter(Boolean),
        missingAnchors: [...document.querySelectorAll('a[href^="#"]')].map(a => a.getAttribute('href')).filter(h => h.length > 1 && h !== '#top' && !document.getElementById(decodeURIComponent(h.slice(1)))),
      };
    });
    for (const h of found.missingAnchors) problems.push(`${path}: a(z) ${h} horgony nem létezik`);
    for (const img of found.imgs) {
      if (!img.src) continue;
      if (img.done && img.w === 0 && img.visible) problems.push(`${path}: a kép nem töltött be (${img.src.replace(BASE, '')})`);
      if (img.src.startsWith(BASE)) { assets++; const s = await status(img.src); if (bad(s)) problems.push(`${path}: kép ${img.src.replace(BASE, '')} → ${s}`); }
    }
    for (const u of found.res) {
      if (!u.startsWith(BASE)) continue;
      assets++;
      const s = await status(u);
      if (bad(s)) problems.push(`${path}: erőforrás ${u.replace(BASE, '')} → ${s}`);
    }
    for (const raw of found.links) {
      if (!raw || raw.startsWith('#') || raw.startsWith('javascript:')) continue;
      if (/^(mailto|tel|sms):/i.test(raw)) { if (!/^(mailto:[^@\s]+@[^@\s]+|tel:\+?[\d\s-]+|sms:)/i.test(raw)) problems.push(`${path}: hibás link ${raw}`); continue; }
      let url;
      try { url = new URL(raw, `${BASE}${path}`); } catch { problems.push(`${path}: hibás link ${raw}`); continue; }
      if (url.origin !== BASE) {
        if (url.protocol !== 'https:') problems.push(`${path}: nem https külső link ${raw}`);
        external.add(url.hostname);
        continue;
      }
      links++;
      const rel = url.pathname + url.search;
      if (url.pathname.startsWith('/api/') || ASSET.test(url.pathname)) { const s = await status(url.href); if (bad(s)) problems.push(`${path}: link ${rel} → ${s}`); continue; }
      if (SKIP_PAGE.test(url.pathname)) continue;
      if (!seen.has(rel)) { seen.add(rel); queue.push(rel); }
    }
    for (const e of p.errs) problems.push(`${path}: JavaScript-hiba: ${e.slice(0, 200)}`);
    for (const e of consoleErrs) problems.push(`${path}: konzolhiba: ${e}`);
    for (const f of [...new Set(failed)]) problems.push(`${path}: sikertelen kérés ${f}`);
  }
  const left = queue.length;
  ok(problems.length === 0, `${label}: ${pages} oldal, ${links} belső link, ${assets} erőforrás rendben${problems.length ? `\n      ${[...new Set(problems)].slice(0, 40).join('\n      ')}` : ''}`);
  ok(left === 0, `${label}: minden megtalált oldalt bejárt (${left} maradt ki a ${MAX}-es korlát miatt)`);
  console.log(`  ${label} – külső oldalak (nem kértük le): ${[...external].sort().join(', ') || 'nincs'}`);
  return seen;
}

const pub = await browser();
const adm = await browser();
try {
  const seenPub = await crawl(pub, null, PUBLIC, 'Nyilvános oldalak');
  ok(['/', '/naptar', '/liga/pokemon-liga', `/hirek/${postId}`].every(x => seenPub.has(x)), 'a főbb oldalak mind sorra kerültek');
  await crawl(adm, ownTok, ADMIN, 'Admin oldalak (tulajdonos)');
  // a megtalált oldaltérkép minden címe is él
  const sm = await (await fetch(`${BASE}/sitemap.xml`)).text();
  const locs = [...sm.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => new URL(m[1]).pathname);
  const dead = [];
  for (const l of locs) { const s = await status(`${BASE}${l}`); if (bad(s)) dead.push(`${l} → ${s}`); }
  ok(locs.length >= 8 && dead.length === 0, `az oldaltérkép mind a ${locs.length} címe él${dead.length ? ` (${dead.join(', ')})` : ''}`);
} finally {
  await pub.close(); await adm.close(); await client.close(); summary();
}
