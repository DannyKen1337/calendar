// Egy album oldala: a cégértáblán az esemény neve (elfér, nem lóg ki), 10 képre tervezett elrendezés, a lapok kiosztása,
// éles nagy képek, nagyító; kevesebb és több képpel is; telefonon; csökkentett mozgásnál álló oldal.
import http from 'node:http';
import sharp from 'sharp';
import { existsSync, readFileSync } from 'node:fs';
import { openDb, browser, page, ok, summary, wait, SHOTS, BASE } from './lib.mjs';

// a képek kiszolgálója: számozott próbaképek (ALBUM_KEPEK mappával valódi fotók: 0-src.jpg, 0-thumb.jpg, …)
const dir = process.env.ALBUM_KEPEK;
const made = new Map();
const img = async (i, kind) => {
  const key = `${i}-${kind}`;
  if (dir && existsSync(`${dir}/${key}.jpg`)) return readFileSync(`${dir}/${key}.jpg`);
  if (!made.has(key)) { const tallPic = i === 14; const w = (kind === 'src' ? 2560 : 900) * (tallPic ? 0.75 : 1); made.set(key, await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${tallPic ? w / 0.75 : w * 0.75}"><rect width="100%" height="100%" fill="hsl(${i * 36} 45% 45%)"/><text x="50%" y="58%" font-size="${w / 4}" fill="#fff" text-anchor="middle">${i + 1}</text></svg>`)).jpeg().toBuffer()); }
  return made.get(key);
};
const server = http.createServer(async (req, res) => { const m = req.url.match(/(\d+)-(src|thumb)\.jpg/); if (!m) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'max-age=60' }); res.end(await img(+m[1], m[2])); });

const { client, db } = await openDb();
const b = await browser();
const errors = [];
try {
  await new Promise(r => server.listen(25879, '127.0.0.1', r));
  const pics = (n) => Array.from({ length: n }, (_, i) => ({ id: `k${i}`, picture: { src: `https://kepek.teszt/${i}-src.jpg`, thumb: `https://kepek.teszt/${i}-thumb.jpg`, alt: '', position: '50% 50%' }, caption: i === 1 ? 'A jelmezverseny' : '' }));
  const album = (id, title, n, date = '2026-10-31') => ({ id, title, date, game: 'Pokémon TCG', store: 'debrecen', pictures: pics(n) });
  await db.collection('website_content').insertOne({ _id: 'site', albums: { title: 'Galéria', lead: '', albums: [album('a', 'Pokeween', 10), album('b', 'Alolan Gym Trials Pokémon liga döntő', 10, '2026-11-28'), album('c', 'Egy kép', 1), album('d', 'Négy kép', 4), album('e', 'Hét kép', 7), album('f', 'Kilenc kép', 9)] } });
  // a próbaképek https-címe a helyi kiszolgálóra
  const open = async (w, h, { reduce = false } = {}) => {
    const p = await page(b, null, w, h);
    await p.setRequestInterception(true);
    p.on('request', async (r) => { const m = r.url().match(/kepek\.teszt\/(.+)$/); if (!m) { r.continue().catch(() => {}); return; } const f = await fetch(`http://127.0.0.1:25879/${m[1]}`); r.respond({ status: 200, contentType: 'image/jpeg', body: Buffer.from(await f.arrayBuffer()) }).catch(() => {}); });
    if (reduce) await p.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
    return p;
  };
  const go = (p, path) => p.goto(`${BASE}${path}`, { waitUntil: 'networkidle2', timeout: 240000 });
  const scrollAll = (p) => p.evaluate(async () => { for (let y = 0; y < document.documentElement.scrollHeight; y += innerHeight * 0.4) { scrollTo(0, y); await new Promise(r => setTimeout(r, 160)); } await new Promise(r => setTimeout(r, 1700)); });
  // a név a tábla belsejében marad, a kis tábla szövege is elfér
  const signFits = (p) => p.evaluate(() => { const sign = document.querySelector('[data-cegertabla]').getBoundingClientRect(); const n = document.querySelector('#album-cim span span').getBoundingClientRect(); const q = document.querySelector('[data-cegertabla] > p'); const r = document.createRange(); r.selectNodeContents(q); const t = r.getBoundingClientRect(); return { l: (n.left - sign.left) / sign.width, r: (sign.right - n.right) / sign.width, t: (n.top - sign.top) / sign.height, b: (sign.bottom - n.bottom) / sign.height, font: Math.round(parseFloat(getComputedStyle(document.querySelector('#album-cim')).fontSize)), plaque: t.width / sign.width, h1: document.querySelector('#album-cim').innerText.replace(/\s+/g, ' ').trim() }; });
  const fits = (f) => f.l >= 0.14 && f.r >= 0.14 && f.t >= 0.08 && f.b >= 0.2 && f.plaque < 0.72;
  const hidden = (p) => p.$$eval('[data-kep]', els => els.filter(e => { const m = new DOMMatrix(getComputedStyle(e).transform); return m.m11 < 0.99; }).length);

  // --- gépen: 10 kép ---
  const p = await open(1440, 900);
  await go(p, '/galeria/pokeween');
  await wait(3000);
  let f = await signFits(p);
  ok(f.h1 === 'POKEWEEN' || f.h1 === 'Pokeween', `a címsor az esemény neve (${f.h1})`);
  ok(fits(f) && f.font >= 70, `a név kitölti, de nem lógja túl a cégértáblát (${JSON.stringify(f)})`);
  const bands = await p.$$eval('[data-sav]', els => els.map(e => `${e.dataset.sav}${e.children.length}`).join(' '));
  ok(bands === 'lead3 fan5 close2', `a 10 kép három sávban (${bands})`);
  const lead = await p.$eval('[data-album-hero] img', i => ({ src: i.currentSrc, w: i.getBoundingClientRect().width, n: i.naturalWidth, ratio: i.getBoundingClientRect().width / i.getBoundingClientRect().height }));
  ok(/-src\.jpg$/.test(lead.src) && Math.abs(lead.ratio - 4 / 3) < 0.03, `a nagy kép a teljes felbontású változat, vágás nélkül (${lead.src.split('/').pop()}, ${Math.round(lead.w)} px)`);
  ok(/0-thumb\.jpg/.test(await p.$eval('[data-album-hero] [data-kep] > span', e => getComputedStyle(e).backgroundImage)), 'a nagy kép alatt ott a bélyegkép, amíg a teljes változat betölt');
  ok((await hidden(p)) === 7, 'a lejjebb lévő 7 lap még lefordítva várja az osztást');
  await p.screenshot({ path: `${SHOTS}album-1.jpg`, quality: 80 });
  await scrollAll(p);
  ok((await hidden(p)) === 0, 'görgetés után minden lap felfordult');
  await p.evaluate(() => scrollTo(0, 0)); await wait(300);
  await p.screenshot({ path: `${SHOTS}album-teljes.jpg`, quality: 75, fullPage: true });
  const table = await p.$eval('[data-sav="fan"]', e => e.getBoundingClientRect().bottom - Math.max(...[...e.querySelectorAll('[data-kep]')].map(x => x.getBoundingClientRect().bottom)));
  ok(table >= 16, `a lapok az asztalon belül maradnak (${Math.round(table)} px)`);
  const cutOff = await p.$$eval('[data-sav="fan"] img, [data-sav="close"] img, [data-album-hero] img', els => els.map(i => Math.abs(i.offsetWidth / i.offsetHeight / (i.naturalWidth / i.naturalHeight) - 1)));
  ok(cutOff.length === 8 && Math.max(...cutOff) < 0.03, `a lapok a képek alakját követik, nincs vágás (legfeljebb ${(Math.max(...cutOff) * 100).toFixed(1)}%)`);
  const overflow = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  ok(overflow <= 0, 'nincs vízszintes görgetés');
  // nagyító: a legyező középső lapja, lapozás, bezáráskor a fókusz az utoljára nézett képen
  await p.evaluate(() => document.querySelectorAll('[data-kep]')[5].scrollIntoView({ block: 'center' })); await wait(300);
  await p.evaluate(() => document.querySelectorAll('[data-kep]')[5].click());
  await p.waitForSelector('[data-nagyito]');
  await p.keyboard.press('ArrowRight'); await wait(200);
  const bar = await p.$eval('[data-nagyito]', e => e.innerText.match(/\d+ \/ \d+/)?.[0]);
  await p.keyboard.press('Escape'); await wait(200);
  ok(bar === '7 / 10' && !(await p.$('[data-nagyito]')) && (await p.evaluate(() => [...document.querySelectorAll('[data-kep]')].indexOf(document.activeElement))) === 6, `nagyító: lapozás és bezárás (${bar})`);
  errors.push(...p.errs);

  // álló kép a kiterített lapok között: álló lap
  await db.collection('website_content').updateOne({ _id: 'site' }, { $set: { 'albums.albums.0.pictures.4.picture.src': 'https://kepek.teszt/14-src.jpg', 'albums.albums.0.pictures.4.picture.thumb': 'https://kepek.teszt/14-thumb.jpg' } });
  await go(p, '/galeria/pokeween'); await scrollAll(p);
  const tallCard = await p.$$eval('[data-sav="fan"] [data-kep]', els => els.map(e => e.offsetWidth / e.offsetHeight));
  ok(tallCard[1] < 0.8 && tallCard[0] > 1.25, `az álló képnek álló lapja van (${tallCard.map(x => x.toFixed(2)).join(', ')})`);
  await p.$eval('[data-sav="fan"]', e => e.scrollIntoView({ block: 'center' })); await wait(300);
  await p.screenshot({ path: `${SHOTS}album-allo.jpg`, quality: 70 });
  await db.collection('website_content').updateOne({ _id: 'site' }, { $set: { 'albums.albums.0.pictures.4.picture.src': 'https://kepek.teszt/4-src.jpg', 'albums.albums.0.pictures.4.picture.thumb': 'https://kepek.teszt/4-thumb.jpg' } });

  // --- hosszú név, kevesebb és több kép ---
  await go(p, '/galeria/alolan-gym-trials-pokemon-liga-donto'); await wait(2700);
  f = await signFits(p);
  ok(fits(f) && f.font >= 34, `a hosszú név két sorban elfér (${JSON.stringify(f)})`);
  await p.screenshot({ path: `${SHOTS}album-hosszu.jpg`, quality: 75 });
  // sokféle hosszú név, gépen és telefonon: mindig a táblán belül marad
  const ph = await open(402, 874);
  const NAMES = ['Riftbound Nexus Night', 'Alolan Gym Trials – Pokémon TCG bajnokság és közösségi nap', 'Magic: The Gathering Commander est a Tavernben', 'One Piece Card Game regionális selejtező és díjátadó 2026 ősz', 'Megszentségteleníthetetlen'];
  for (const [i, name] of NAMES.entries()) {
    await db.collection('website_content').updateOne({ _id: 'site' }, { $set: { 'albums.albums.1.title': name } });
    const sizes = [];
    for (const [x, kind] of [[p, 'gep'], [ph, 'telefon']]) {
      await go(x, '/galeria/b'); await wait(2700);
      const q = await signFits(x);
      sizes.push(q.font); ok(fits(q) && q.font >= (kind === 'gep' ? 34 : 15), `${kind}: „${name}” elfér (${q.font} px, ${[q.l, q.r, q.t, q.b].map(v => v.toFixed(2)).join(' ')})`);
      await x.screenshot({ path: `${SHOTS}album-nev-${kind}-${i}.jpg`, quality: 75, clip: { x: 0, y: 0, width: kind === 'gep' ? 1440 : 402, height: kind === 'gep' ? 560 : 400 } });
    }
  }
  await ph.close();
  await db.collection('website_content').updateOne({ _id: 'site' }, { $set: { 'albums.albums.1.title': 'Alolan Gym Trials Pokémon liga döntő' } });
  for (const [slug, want] of [['egy-kep', 'lead1'], ['negy-kep', 'lead3 close1'], ['het-kep', 'lead3 fan4'], ['kilenc-kep', 'lead3 fan4 close2']]) {
    await go(p, `/galeria/${slug}`); await scrollAll(p);
    const got = await p.$$eval('[data-sav]', els => els.map(e => `${e.dataset.sav}${e.children.length}`).join(' '));
    const small = await p.$$eval('[data-kep]', els => els.filter(e => e.offsetWidth < 100 || e.offsetHeight < 100).length);
    ok(got === want && !small && !(await hidden(p)), `${slug}: ${got}`);
    await p.evaluate(() => scrollTo(0, 0)); await wait(200);
    await p.screenshot({ path: `${SHOTS}album-${slug}.jpg`, quality: 60, fullPage: true });
  }

  // --- a Galériából: a borító az első kép helyére nő ---
  await go(p, '/galeria');
  await p.evaluate(() => { window.__vt = 0; const o = document.startViewTransition?.bind(document); if (o) document.startViewTransition = (...x) => { window.__vt++; return o(...x); }; });
  await p.evaluate(() => [...document.querySelectorAll('[data-album]')].find(x => /Pokeween/.test(x.textContent)).click());
  await p.waitForSelector('[data-cegertabla]', { timeout: 20000 });
  for (const ms of [350, 500, 450, 500]) { await wait(ms); await p.screenshot({ path: `${SHOTS}album-nyitas-${ms}-${Date.now() % 100000}.jpg`, quality: 60 }); }
  ok((await p.evaluate(() => window.__vt)) >= 1, 'albumnyitáskor a borító átnő a nagy képbe');

  // --- telefonon ---
  for (const [w, h] of [[402, 874], [360, 740]]) {
    const m = await open(w, h);
    await go(m, '/galeria/pokeween'); await wait(2800);
    f = await signFits(m);
    ok(fits(f) && f.font >= 34, `${w} px: a név elfér a magas táblán (${JSON.stringify(f)})`);
    const mlead = await m.$eval('[data-album-hero] img', i => i.currentSrc.split('/').pop());
    ok(/thumb/.test(mlead), `${w} px: telefonon a kisebb változat töltődik (${mlead})`);
    await scrollAll(m);
    const tap = await m.evaluate(() => { const c = [...document.querySelectorAll('[data-sav="fan"] [data-kep]')].map(e => e.getBoundingClientRect()); return { sw: document.documentElement.scrollWidth, out: c.filter(r => r.left < -2 || r.right > innerWidth + 2).length, strip: Math.round(Math.min(...c.slice(1).map((r, i) => (r.top > c[i].top + 120 ? 999 : r.left - c[i].left)))) }; });
    ok(tap.sw <= w && !tap.out && tap.strip >= 44 && !(await hidden(m)), `${w} px: a kiterített lapok elférnek, és egyenként is megfoghatók (${JSON.stringify(tap)})`);
    await m.evaluate(() => scrollTo(0, 0)); await wait(200);
    await m.screenshot({ path: `${SHOTS}album-telefon-${w}.jpg`, quality: 75, fullPage: true });
    if (w === 402) { await go(m, '/galeria/alolan-gym-trials-pokemon-liga-donto'); await wait(2700); f = await signFits(m); ok(fits(f) && f.font >= 24, `telefonon a hosszú név három sorban (${JSON.stringify(f)})`); await m.screenshot({ path: `${SHOTS}album-telefon-hosszu.jpg`, quality: 75 }); }
    errors.push(...m.errs);
    await m.close();
  }

  // --- csökkentett mozgás: minden a helyén, azonnal ---
  const r = await open(1440, 900, { reduce: true });
  await go(r, '/galeria/pokeween');
  ok((await hidden(r)) === 0 && (await r.$eval('[data-cegertabla]', e => getComputedStyle(e).animationName)) === 'none', 'csökkentett mozgásnál nincs lengés és osztás');
  errors.push(...r.errs);
  ok(!errors.length, `nincs böngészőhiba (${errors.join(' | ') || 'nincs'})`);
} finally {
  await b.close(); await client.close(); server.close();
}
summary();
