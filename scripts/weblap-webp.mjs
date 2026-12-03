// A weboldal beépített PNG képeiből azonos felbontású WebP (a címeket a weblap/lib/basePath.js cseréli). Futtatás: node scripts/weblap-webp.mjs
import sharp from 'sharp';
import { statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { WEBP_IMAGES } from '../weblap/lib/basePath.js';

const root = fileURLToPath(new URL('../public/weblapteszt', import.meta.url));
for (const png of WEBP_IMAGES) {
  const out = `${root}${png.replace(/\.png$/, '.webp')}`;
  await sharp(`${root}${png}`).webp({ quality: 80, alphaQuality: 90, effort: 6 }).toFile(out);
  console.log(png, Math.round(statSync(`${root}${png}`).size / 1024), '→', Math.round(statSync(out).size / 1024), 'KB');
}
