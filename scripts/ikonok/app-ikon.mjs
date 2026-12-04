// A Tavern alkalmazás ikonjai és a böngészőfül ikonja (app/favicon.ico) az eredeti pajzsból (pajzs-forras.png). Futtatás: node scripts/ikonok/app-ikon.mjs
import sharp from 'sharp';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));

// A favicon kivágásából fehér foltok maradtak, sötét háttéren látszanának
async function cleanShield() {
  const { data, info } = await sharp(`${root}scripts/ikonok/pajzs-forras.png`).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  for (let i = 0; i < data.length; i += 4) {
    const max = Math.max(data[i], data[i + 1], data[i + 2]);
    const min = Math.min(data[i], data[i + 1], data[i + 2]);
    if (min > 120 && max - min < 45) data[i + 3] = 0;
  }
  return sharp(data, { raw: info }).png().toBuffer();
}

const background = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512">
  <defs><radialGradient id="g" cx="50%" cy="40%" r="75%"><stop offset="0" stop-color="#3a2326"/><stop offset="0.6" stop-color="#1a1214"/><stop offset="1" stop-color="#0f0b0c"/></radialGradient></defs>
  <rect width="512" height="512" fill="url(#g)"/></svg>`);

const shield = await cleanShield();
// az albumok kártyahátára, átlátszó háttérrel (weblap/album.module.css)
await sharp(shield).webp({ quality: 88, alphaQuality: 95, effort: 6 }).toFile(`${root}public/weblapteszt/brand/pajzs.webp`);
await sharp(shield).resize(96, 96, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png({ compressionLevel: 9, palette: true }).toFile(`${root}app/favicon.ico`);
async function icon(file, size, shieldHeight) {
  const logo = await sharp(shield).resize({ height: shieldHeight, kernel: 'lanczos3' }).toBuffer();
  const full = await sharp(background).composite([{ input: logo }]).png().toBuffer();
  await sharp(full).resize(size, size).removeAlpha().png({ compressionLevel: 9 }).toFile(`${root}public/${file}`);
}

await icon('tavern-icon-180.png', 180, 420);
await icon('tavern-icon-192.png', 192, 440);
await icon('tavern-icon-512.png', 512, 440);
// a Tavern Admin ikonja kicsinyítve, hogy az Android kör alakúra vágva se csonkítsa a keretét
await sharp(background).composite([{ input: await sharp(`${root}public/admin-icon-512.png`).extract({ left: 36, top: 36, width: 440, height: 440 }).composite([{ input: Buffer.from('<svg width="330" height="330"><rect width="330" height="330" rx="69"/></svg>'), blend: 'dest-in' }]).resize(330).png().toBuffer() }]).png({ compressionLevel: 9 }).toFile(`${root}public/admin-icon-maskable-512.png`);
// maskable: a pajzs a középső 80%-os körön belül marad
await icon('tavern-icon-maskable-512.png', 512, 340);
