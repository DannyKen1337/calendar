// Az alkalmazást bemutató Facebook-poszt képei (a felhasználó kérése, 2026-12-04): node scripts/app-poszt/keszit.mjs [mappa]
// Alapból az asztalra, a „Tavern app poszt” mappába. A képernyőképek a www.tavern.hu mostani adataival készülnek; alájuk az
// alkalmazás menüsávja kerül (sav-*.png). Kézzel frissítendő: a három értesítés és a dátum a kepek.html-ben (#k3).
// A ligák képernyője szándékosan nincs rajta (játékosok nevei).
import { copyFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import puppeteer from 'puppeteer-core';
import sharp from 'sharp';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const OUT = process.argv[2] || join(homedir(), 'Desktop', 'Tavern app poszt');
const SITE = 'https://www.tavern.hu';
const NAMES = ['1-a-tavern-a-zsebedben', '2-mindent-egy-helyen', '3-ertesitesek', '4-telepites-iphone', '5-telepites-android'];
const wait = (ms) => new Promise(r => setTimeout(r, ms));
const tmp = mkdtempSync(join(tmpdir(), 'app-poszt-'));
mkdirSync(OUT, { recursive: true });
const b = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new' });
try {
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 780, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  await p.evaluateOnNewDocument(() => sessionStorage.setItem('tavern-tolto', '1'));
  const open = async (path, ms) => { await p.goto(SITE + path, { waitUntil: 'networkidle2', timeout: 60000 }); await wait(ms); };
  const shot = async (name, bar) => sharp(await p.screenshot()).composite([{ input: join(HERE, `sav-${bar}.png`), left: 0, top: 1440 }]).png().toFile(join(tmp, `elo-${name}.png`));
  await open('/', 4000); await shot('fooldal', 'fooldal');
  await open('/elorendeles', 2500); await shot('elorendeles', 'elorendeles');
  await open('/naptar', 2500);
  await p.evaluate(() => [...document.querySelectorAll('a,button')].find(x => /Debrecen/.test(x.textContent) && /Megnyitom/.test(x.textContent))?.click());
  await wait(6000); await shot('naptar', 'naptar');
  await p.evaluate(() => [...document.querySelectorAll('button,[role=tab],label')].find(x => x.textContent.trim() === 'Lista')?.click());
  await wait(3000); await shot('lista', 'naptar');

  copyFileSync(join(HERE, 'kepek.html'), join(tmp, 'kepek.html'));
  copyFileSync(new URL('../../public/tavern-icon-512.png', import.meta.url), join(tmp, 'ikon.png'));
  const q = await b.newPage();
  await q.setViewport({ width: 1080, height: 1350 });
  await q.goto(pathToFileURL(join(tmp, 'kepek.html')).href, { waitUntil: 'networkidle0' });
  await q.evaluate(() => document.fonts.ready);
  for (const [i, n] of NAMES.entries()) await (await q.$(`section:nth-of-type(${i + 1})`)).screenshot({ path: join(OUT, `${n}.png`) });
  copyFileSync(join(HERE, 'szoveg.txt'), join(OUT, 'szoveg.txt'));
  console.log(`Kész: ${OUT}`);
} finally { await b.close(); rmSync(tmp, { recursive: true, force: true }); }
