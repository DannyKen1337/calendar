#!/usr/bin/env node
// A jogi szövegek (weblap/lib/legalTexts.js, a jogi/*.md-ből) nyomtatható PDF-ben, a tulajdonosoknak (jogi/pdf/).
// Ugyanaz a szöveg, ami a weboldalon van; fehér háttér, A4. Chrome kell hozzá (CHROME_PATH felülírja).
//   node scripts/jogi-pdf.mjs
import fs from 'node:fs';
import puppeteer from 'puppeteer-core';
import { LEGAL } from '../weblap/lib/legalTexts.js';

const CHROME = process.env.CHROME_PATH || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome');
const OUT = new URL('../jogi/pdf/', import.meta.url);
fs.mkdirSync(OUT, { recursive: true });
const FILES = { aszf: 'Tavern-ASZF.pdf', adatkezeles: 'Tavern-Adatkezelesi-tajekoztato.pdf', impresszum: 'Tavern-Impresszum.pdf' };

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const line = (t) => { const m = /^([A-ZÁÉÍÓÖŐÚÜŰ][^:[\]]{1,40}):\s+(.+)$/.exec(t); return m && t.length < 700 ? `<b>${esc(m[1])}:</b> ${esc(m[2])}` : esc(t); };
const html = (d) => `<!doctype html><html lang="hu"><head><meta charset="utf-8"><title>${esc(d.title)}</title><style>
  @page { size: A4; margin: 18mm 18mm 20mm; }
  body { font-family: "Segoe UI", Arial, sans-serif; font-size: 10.5pt; line-height: 1.5; color: #111; }
  h1 { font-size: 20pt; margin: 0 0 4mm; } h2 { font-size: 13pt; margin: 7mm 0 2mm; break-after: avoid; }
  h3 { font-size: 11pt; margin: 5mm 0 1.5mm; break-after: avoid; } h4 { font-size: 10.5pt; margin: 4mm 0 1mm; break-after: avoid; }
  p { margin: 0 0 2.2mm; } ul { margin: 0 0 2.5mm; padding-left: 6mm; } li { margin: 0.6mm 0; }
  .meta { color: #555; font-size: 9pt; margin-bottom: 6mm; }
</style></head><body><h1>${esc(d.title)}</h1><div class="meta">www.tavern.hu · TAVERN DB Játékszervező Kft.</div>${d.blocks.map(b => {
  if (/^h[234]$/.test(b.t)) return `<${b.t}>${esc(b.text)}</${b.t}>`;
  if (b.t === 'ul') return `<ul>${b.items.map(i => `<li>${line(i)}</li>`).join('')}</ul>`;
  return `<p>${b.text.split('\n').map(line).join('<br>')}</p>`;
}).join('\n')}</body></html>`;

const browser = await puppeteer.launch({ executablePath: CHROME, headless: true });
try {
  const page = await browser.newPage();
  for (const [key, file] of Object.entries(FILES)) {
    await page.setContent(html(LEGAL[key]), { waitUntil: 'load' });
    await page.pdf({ path: new URL(file, OUT), format: 'A4', printBackground: true, displayHeaderFooter: true,
      headerTemplate: '<span></span>',
      footerTemplate: `<div style="font-size:8pt;color:#777;width:100%;text-align:center">${esc(LEGAL[key].title)} · <span class="pageNumber"></span>. oldal / <span class="totalPages"></span></div>` });
    console.log(`jogi/pdf/${file}`);
  }
} finally { await browser.close(); }
