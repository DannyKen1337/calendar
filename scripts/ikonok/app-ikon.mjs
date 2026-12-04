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
// Tavern Naptár: a pajzs egy arany naptárlapon (kis méretben is megkülönböztethető a másik két alkalmazástól)
async function calendarIcon(file, size, scale) {
  const page = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512"><g transform="translate(256 256) scale(${scale}) translate(-256 -256)">
    <rect x="66" y="84" width="380" height="364" rx="48" fill="#120c0d" stroke="#e5b15d" stroke-width="16"/>
    <path d="M66 176V132a48 48 0 0 1 48-48h284a48 48 0 0 1 48 48v44Z" fill="#e5b15d"/>
    <g stroke="#120c0d" stroke-width="44" stroke-linecap="round"><path d="M164 62v58M348 62v58"/></g><g stroke="#e5b15d" stroke-width="22" stroke-linecap="round"><path d="M164 62v58M348 62v58"/></g></g></svg>`);
  const logo = await sharp(shield).resize({ height: Math.round(236 * scale) }).toBuffer({ resolveWithObject: true });
  const full = await sharp(background).composite([{ input: page }, { input: logo.data, left: Math.round(256 - logo.info.width / 2), top: Math.round(256 + (312 - 256) * scale - logo.info.height / 2) }]).png().toBuffer();
  await sharp(full).resize(size, size).removeAlpha().png({ compressionLevel: 9 }).toFile(`${root}public/${file}`);
}
await calendarIcon('naptar-icon-180.png', 180, 0.94);
await calendarIcon('naptar-icon-192.png', 192, 0.94);
await calendarIcon('naptar-icon-512.png', 512, 0.94);
await calendarIcon('naptar-icon-maskable-512.png', 512, 0.72);
// a Tavern Admin ikonja kicsinyítve, hogy az Android kör alakúra vágva se csonkítsa a keretét
await sharp(background).composite([{ input: await sharp(`${root}public/admin-icon-512.png`).extract({ left: 36, top: 36, width: 440, height: 440 }).composite([{ input: Buffer.from('<svg width="330" height="330"><rect width="330" height="330" rx="69"/></svg>'), blend: 'dest-in' }]).resize(330).png().toBuffer() }]).png({ compressionLevel: 9 }).toFile(`${root}public/admin-icon-maskable-512.png`);
// maskable: a pajzs a középső 80%-os körön belül marad
await icon('tavern-icon-maskable-512.png', 512, 340);
