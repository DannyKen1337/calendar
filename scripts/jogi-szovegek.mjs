#!/usr/bin/env node
// A jogi szövegek (jogi/*.txt, a tulajdonosoktól) átalakítása a weboldal adatfájljává (weblap/lib/legalTexts.js).
// A szövegen nem változtat, csak tagolja: a megjelölt sorok címek (h1–h4), a többi sor egy-egy bekezdés.
// Ha a txt változik, futtasd újra:  node scripts/jogi-szovegek.mjs
// (a sorszámok a txt sorai; ha a szöveg sorai elcsúsznak, a címek listáját is igazítani kell)
import fs from 'node:fs';

const read = (f) => fs.readFileSync(new URL(`../jogi/${f}`, import.meta.url), 'utf8').replace(/^﻿/, '').split(/\r?\n/);
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

const DOCS = {
  adatkezeles: {
    file: 'tavernADATK.txt',
    title: 'Adatkezelési tájékoztató',
    h1: [1],
    h2: [4, 11, 16, 25, 27, 31, 33, 36, 40, 42, 65],
    h3: [44, 48, 50, 52, 54, 56, 58, 61],
  },
  aszf: {
    file: 'tavernASZF.txt',
    title: 'Általános szerződési feltételek',
    h1: [1],
    h2: [27, 56, 81, 95, 101, 110, 143, 149, 312, 322, 332, 360, 372, 387, 393, 401, 429, 545],
    h3: [89, 188, 334, 340, 346, 354, 362, 366, 374, 377, 380, 431, 450, 456, 464, 465, 470, 476, 482, 488, 490, 496, 502, 509, 551, 582, 617],
    h4: [553, 557, 565, 570, 574, 584, 588, 592, 596, 600, 604, 619, 623, 628, 636, 651, 672, 680, 690, 694,
      190, 196, 203, 209, 215, 221, 227, 233, 239, 245, 251, 257, 263, 269, 276, 282, 288, 294, 300, 306],
  },
};

const out = {};
for (const [key, d] of Object.entries(DOCS)) {
  const lines = read(d.file);
  const level = (n) => (d.h1?.includes(n) ? 'h1' : d.h2?.includes(n) ? 'h2' : d.h3?.includes(n) ? 'h3' : d.h4?.includes(n) ? 'h4' : null);
  const blocks = [];
  lines.forEach((raw, i) => {
    const text = raw.replace(/ /g, ' ').replace(/\s+/g, ' ').trim();
    if (!text) return;
    const t = level(i + 1);
    if (t === 'h1') return; // a cím az oldal fejléce
    blocks.push(t ? { t, text } : { t: 'p', text });
  });
  // minden kijelölt sor tényleg szöveg-e (ha a txt elcsúszott, itt kiderül)
  for (const n of [...(d.h2 || []), ...(d.h3 || []), ...(d.h4 || [])]) {
    if (!lines[n - 1]?.trim()) throw new Error(`${d.file}: a(z) ${n}. sor üres, a címek listája elcsúszott`);
  }
  out[key] = { title: d.title, blocks };
}

// az impresszum (a tulajdonosoktól kapott kép átírása: jogi/image.png)
out.impresszum = {
  title: 'Impresszum',
  blocks: [
    { t: 'h2', text: 'Üzemeltető' },
    { t: 'p', text: 'Név: TAVERN DB Játékszervező Korlátolt Felelősségű Társaság' },
    { t: 'p', text: 'Székhely: 4024 Debrecen, Vígkedvű Mihály utca 41.' },
    { t: 'p', text: 'E-mail cím: taverndebrecen@gmail.com' },
    { t: 'p', text: 'Nyilvántartó kamara: Debreceni Kereskedelmi és Iparkamara' },
    { t: 'p', text: 'Adószám: 25820070-2-09' },
    { t: 'p', text: 'Közösségi adószám: HU25820070' },
    { t: 'p', text: 'Bankszámlaszám: 10403428-50526753-82521005' },
    { t: 'p', text: 'Számlavezető bank: Kereskedelmi és Hitelbank Zrt' },
    { t: 'h2', text: 'Tárhelyszolgáltató' },
    { t: 'p', text: 'Tárhely szolgáltató neve: DomainTank Informatikai Kft.' },
    { t: 'p', text: 'Székhelye: 2151 Fót, Alagi utca 12/B' },
    { t: 'p', text: 'Cégjegyzékszáma: 13-09-153036' },
    { t: 'p', text: 'E-mail címe: ugyfelszolgalat@domaintank.hu' },
  ],
};

const banner = '// KÉSZÍTETTE: scripts/jogi-szovegek.mjs a jogi/*.txt fájlokból. Kézzel ne szerkeszd: a txt-t javítsd, és futtasd újra.\n';
fs.writeFileSync(new URL('../weblap/lib/legalTexts.js', import.meta.url), `${banner}export const LEGAL = ${JSON.stringify(out, null, 1)};\n`);
console.log(Object.entries(out).map(([k, v]) => `${k}: ${v.blocks.length} blokk, ${v.blocks.filter(b => b.t !== 'p').length} cím`).join(' | '));
