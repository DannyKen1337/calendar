// Weboldal, Galéria: eseményenként (albumonként) legfeljebb 10 kép (a tulajdonosok döntése, 2026-11-29). Egy 13 képes mappából
// csak 10 kép töltődik fel (a többi fel sem kerül a tárhelyre), a feltöltő üzenetet kap; a teli albumba újabb kép nem kerül.
// A képek a Vercel Blobra mennek (hamis tárhely: tests/e2e/fake-imgbb.mjs, FAKE_IMGBB=1).
import { openDb, token, browser, page, ok, summary, SHOTS, BASE } from './lib.mjs';
import { mkdirSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const { client, db } = await openDb();
const id = (await db.collection('users').insertOne({ username: 'AlbumKorlat', email: 'ak@x.hu', password: 'x', role: 'admin', features: ['website'], allowedCategories: [], allowedStores: [] })).insertedId;
const editor = await token(id, 'AlbumKorlat', 'admin');
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const DIR = join(mkdtempSync(join(tmpdir(), 'tavern-e2e-album-')), 'Események');
mkdirSync(join(DIR, 'Nagy verseny 2026-12-01'), { recursive: true });
for (let i = 1; i <= 13; i++) writeFileSync(join(DIR, 'Nagy verseny 2026-12-01', `${String(i).padStart(2, '0')}.png`), PNG);
const finished = (p) => p.waitForFunction(() => /Kész: \d+ \/ \d+ kép/.test(document.querySelector('[data-mappa]')?.textContent || ''), { timeout: 90000 }).catch(() => {});

const b = await browser();
try {
  const a = await page(b, editor);
  await a.goto(`${BASE}/weblapteszt/admin?lap=albums`, { waitUntil: 'networkidle2', timeout: 240000 });
  await a.waitForSelector('[data-mappa] input[type=file]', { timeout: 120000 });
  const uploadsBefore = await a.evaluate(() => 0);
  await (await a.$('[data-mappa] input[type=file]')).uploadFile(DIR);
  await finished(a);
  const run = await a.$eval('[data-mappa]', el => el.textContent);
  const heads = await a.$$eval('details summary b', els => els.map(e => e.textContent));
  ok(heads.some(h => /^Nagy verseny · 2026-12-01 · 10 kép/.test(h)), `a 13 képből 10 került az albumba (${heads.join(' | ')})`);
  ok(/csak 10 kép fért el, 3 kimaradt/.test(run) && /legfeljebb 10 kép/.test(run), `a feltöltő üzenetet kap (${run.slice(0, 220)})`);
  // csak 10 kép (+ a kisebb változatok) ment fel a tárhelyre: a 3 kimaradt fel sem töltődött
  const stored = await (await fetch('http://127.0.0.1:25875/', { headers: { Authorization: 'Bearer vercel_blob_rw_teszt_titok' } })).json();
  const mains = stored.blobs.filter(x => !/kep-kicsi/.test(x.pathname));
  ok(mains.length === 10 + uploadsBefore, `a tárhelyre csak 10 kép ment fel (${mains.length})`);
  // kinyitva a képek számlálója: 10 / 10
  await a.evaluate(() => { const d = [...document.querySelectorAll('details')].find(x => /Nagy verseny/.test(x.querySelector('summary')?.textContent || '')); if (d) d.open = true; });
  ok(/10 \/ 10/.test(await a.evaluate(() => document.body.innerText)), 'kinyitva látszik, hogy az album tele van (10 / 10)');
  await a.screenshot({ path: `${SHOTS}album-korlat.jpg`, quality: 60, fullPage: true });

  // a teli albumba újabb mappa: semmi nem megy fel
  await (await a.$('[data-mappa] input[type=file]')).uploadFile(DIR);
  await finished(a);
  const run2 = await a.$eval('[data-mappa]', el => el.textContent);
  const stored2 = await (await fetch('http://127.0.0.1:25875/', { headers: { Authorization: 'Bearer vercel_blob_rw_teszt_titok' } })).json();
  ok(/az album tele van/.test(run2) && stored2.blobs.filter(x => !/kep-kicsi/.test(x.pathname)).length === 10, `a teli albumba nem kerül több kép, és fel sem töltődik (${run2.slice(0, 160)})`);
  console.log('  böngészőhibák:', a.errs.join(' | ') || 'nincs');
} finally {
  await b.close(); await client.close(); summary();
}
