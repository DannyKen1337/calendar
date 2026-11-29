#!/usr/bin/env node
// A jogi szövegek (jogi/aszf.md, jogi/adatkezeles.md, jogi/impresszum.md) átalakítása a weboldal adatfájljává
// (weblap/lib/legalTexts.js). A forrás egyszerű jelöléses szöveg:
//   # Cím (az első sor; az oldal fejléce)   ## / ### / #### alcímek   - felsorolás   üres sor: új bekezdés
//   egymás utáni sorok egy bekezdésben sortöréssel   [Javaslat: …] [Kitöltendő: …] [Ellenőrizendő: …]: az átnézőnek
//   szóló jelölés (a weboldalon kiemelve; élesítés előtt ki kell venni vagy ki kell tölteni).
// Az eredeti, a tulajdonosoktól kapott szövegek: jogi/tavernASZF.txt, jogi/tavernADATK.txt, jogi/image.png.
// Ha egy .md változik, futtasd újra:  node scripts/jogi-szovegek.mjs
import fs from 'node:fs';

const DOCS = ['aszf', 'adatkezeles', 'impresszum'];

function parse(src) {
  const lines = src.replace(/^﻿/, '').replace(/\r\n/g, '\n').split('\n');
  let title = '';
  const blocks = [];
  let para = null;
  let list = null;
  const flush = () => {
    if (para) blocks.push({ t: 'p', text: para.join('\n') });
    if (list) blocks.push({ t: 'ul', items: list });
    para = null; list = null;
  };
  for (const raw of lines) {
    const line = raw.trimEnd();
    const h = /^(#{1,4})\s+(.+)$/.exec(line);
    if (h) {
      flush();
      if (h[1].length === 1) title = h[2].trim();
      else blocks.push({ t: `h${h[1].length}`, text: h[2].trim() });
      continue;
    }
    const li = /^\s*-\s+(.+)$/.exec(line);
    if (li) {
      if (para) { blocks.push({ t: 'p', text: para.join('\n') }); para = null; }
      (list ||= []).push(li[1].trim());
      continue;
    }
    if (!line.trim()) { flush(); continue; }
    if (list) { blocks.push({ t: 'ul', items: list }); list = null; }
    (para ||= []).push(line.trim());
  }
  flush();
  if (!title) throw new Error('hiányzik a cím (# …) az első sorokból');
  return { title, blocks };
}

const out = {};
for (const key of DOCS) {
  const file = new URL(`../jogi/${key}.md`, import.meta.url);
  try { out[key] = parse(fs.readFileSync(file, 'utf8')); } catch (err) { throw new Error(`jogi/${key}.md: ${err.message}`); }
}

const banner = '// KÉSZÍTETTE: scripts/jogi-szovegek.mjs a jogi/*.md fájlokból. Kézzel ne szerkeszd: az .md-t javítsd, és futtasd újra.\n';
fs.writeFileSync(new URL('../weblap/lib/legalTexts.js', import.meta.url), `${banner}export const LEGAL = ${JSON.stringify(out, null, 1)};\n`);
const notes = (d) => JSON.stringify(d).match(/\[(Javaslat|Kitöltendő|Ellenőrizendő):/g)?.length || 0;
console.log(Object.entries(out).map(([k, v]) => `${k}: ${v.blocks.length} blokk, ${v.blocks.filter(b => /^h/.test(b.t)).length} cím, ${notes(v)} jelölés`).join(' | '));
