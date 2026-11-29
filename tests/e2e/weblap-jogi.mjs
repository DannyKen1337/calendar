// Weboldal, jogi oldalak: ÁSZF (/aszf), adatkezelési tájékoztató (/adatkezeles), impresszum (/impresszum) a tulajdonosok
// szövegével, változatlanul (weblap/lib/legalTexts.js a jogi/*.txt-ből). Tartalomjegyzék (ÁSZF), kattintható e-mail és
// webcímek, a főoldal és az aloldalak láblécében a három link, telefonon nincs vízszintes görgetés.
import { browser, page, ok, summary, wait, SHOTS, BASE } from './lib.mjs';

const PAGES = [
  { path: '/aszf', title: 'Általános szerződési feltételek', text: 'Az árak forintban értendők, tartalmazzák a 27%-os ÁFÁ-t.', toc: true },
  { path: '/adatkezeles', title: 'Adatkezelési tájékoztató', text: 'Az Adatkezelő adatvédelmi tisztviselőt nem jelölt ki.', toc: true, also: 'A weboldal adatkezelései' },
  { path: '/impresszum', title: 'Impresszum', text: 'TAVERN DB Játékszervező Korlátolt Felelősségű Társaság', toc: false },
];

const b = await browser();
try {
  const p = await page(b, null);
  for (const pg of PAGES) {
    const res = await p.goto(`${BASE}${pg.path}`, { waitUntil: 'networkidle2', timeout: 240000 });
    const info = await p.evaluate(() => ({
      h1: document.querySelector('h1')?.textContent,
      text: document.querySelector('[data-jogi]')?.innerText || '',
      toc: [...document.querySelectorAll('[data-tartalom] a')].map(a => a.getAttribute('href')),
      mail: [...document.querySelectorAll('[data-jogi] a[href^="mailto:"]')].map(a => a.getAttribute('href')),
      title: document.title,
      foot: [...document.querySelectorAll('footer [data-jogi-linkek] a')].map(a => a.getAttribute('href')),
    }));
    ok(res.status() === 200 && info.h1 === pg.title && info.title.startsWith(pg.title), `${pg.path}: betölt, a címe „${info.h1}”`);
    ok(info.text.includes(pg.text) && (!pg.also || info.text.includes(pg.also)), `${pg.path}: a szöveg megvan („${pg.text.slice(0, 40)}…”${pg.also ? `, „${pg.also}”` : ''})`);
    ok(info.mail.includes('mailto:taverndebrecen@gmail.com'), `${pg.path}: az e-mail cím kattintható`);
    ok(info.foot.join(',') === '/aszf,/adatkezeles,/impresszum', `${pg.path}: alul a három jogi link (${info.foot.join(', ')})`);
    if (pg.toc) {
      const missing = await p.evaluate((hrefs) => hrefs.filter(h => !document.getElementById(h.slice(1))), info.toc);
      ok(info.toc.length >= 5 && missing.length === 0, `${pg.path}: tartalomjegyzék (${info.toc.length} pont), minden linkje létező címre mutat`);
    }
    await p.screenshot({ path: `${SHOTS}jogi-${pg.path.slice(1)}.jpg`, quality: 60 });
  }
  // az ÁSZF-ben a webcímek is linkek (pl. a békéltető testületek oldala)
  await p.goto(`${BASE}/aszf`, { waitUntil: 'networkidle2' });
  ok(await p.$$eval('[data-jogi] a[href="https://bekeltetes.hu"]', a => a.length) >= 1, 'a webcímek kattinthatók (bekeltetes.hu)');
  const extra = await p.evaluate(() => ({ notes: document.querySelectorAll('[data-jogi-jeloles]').length, lists: document.querySelectorAll('[data-jogi] ul li').length, minta: /Elállási nyilatkozat-minta/.test(document.body.innerText) && document.body.innerText.includes('Alulírott/ak kijelentem'), odr: /Online vitarendezési platform/.test(document.body.innerText) }));
  ok(extra.notes >= 5 && extra.lists >= 10, `az átnézőnek szóló jelölések kiemelve (${extra.notes}), a felsorolások listaként (${extra.lists})`);
  ok(extra.minta && !extra.odr, 'benne az elállási nyilatkozat-minta, a megszűnt online vitarendezési platform nincs');
  // tartalomjegyzékből a címhez ugrik
  const first = await p.$eval('[data-tartalom] a', a => a.getAttribute('href'));
  await p.click(`[data-tartalom] a[href="${first}"]`);
  await wait(400);
  ok(await p.evaluate((id) => { const r = document.getElementById(id).getBoundingClientRect(); return r.top >= 0 && r.top < innerHeight / 2; }, first.slice(1)), 'a tartalomjegyzékből a címhez ugrik');

  // a főoldal láblécében is ott a három link
  await p.goto(`${BASE}/`, { waitUntil: 'networkidle2' });
  ok((await p.$$eval('footer [data-jogi-linkek] a', as => as.map(a => a.getAttribute('href')))).join(',') === '/aszf,/adatkezeles,/impresszum', 'a főoldal láblécében a három jogi link');

  // telefonon
  const ph = await page(b, null, 402, 874);
  for (const pg of PAGES) {
    await ph.goto(`${BASE}${pg.path}`, { waitUntil: 'networkidle2' });
    ok(await ph.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${pg.path}: telefonon nincs vízszintes görgetés`);
  }
  await ph.goto(`${BASE}/aszf`, { waitUntil: 'networkidle2' });
  await ph.screenshot({ path: `${SHOTS}jogi-aszf-telefon.jpg`, quality: 60 });
  console.log('  böngészőhibák:', [...p.errs, ...ph.errs].join(' | ') || 'nincs');
} finally {
  await b.close(); summary();
}
