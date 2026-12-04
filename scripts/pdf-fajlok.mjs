// A PDF-megjelenítő (pdfjs-dist) segédfájljai a public/pdf mappába: a feldolgozó, a képdekóderek és az alapbetűk.
// A csomag frissítése után futtatni kell: node scripts/pdf-fajlok.mjs (a lib/mailAttachments.test.mjs szól, ha elmaradt).
import { cpSync, mkdirSync, readdirSync, rmSync } from 'node:fs';

const FROM = new URL('../node_modules/pdfjs-dist/', import.meta.url);
const TO = new URL('../public/pdf/', import.meta.url);
rmSync(TO, { recursive: true, force: true });
for (const dir of ['wasm', 'standard_fonts']) {
  mkdirSync(new URL(`${dir}/`, TO), { recursive: true });
  for (const f of readdirSync(new URL(`${dir}/`, FROM))) if (!/quickjs/i.test(f)) cpSync(new URL(`${dir}/${f}`, FROM), new URL(`${dir}/${f}`, TO));
}
// .js néven: így a böngésző és a gyorsítótár is scriptként kezeli
cpSync(new URL('legacy/build/pdf.worker.min.mjs', FROM), new URL('pdf.worker.min.js', TO));
cpSync(new URL('LICENSE', FROM), new URL('LICENSE', TO));
