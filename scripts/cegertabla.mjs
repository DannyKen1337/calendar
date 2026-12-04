// Az albumok fejlécének üres cégértáblája a Tavern cégéréből: a jobb fele felirat nélkül, balra tükrözve. A magas változat
// (telefon) ugyanez, nyújtott oldalakkal. Futtatás: node scripts/cegertabla.mjs
import sharp from 'sharp';
import { fileURLToPath } from 'node:url';

const brand = fileURLToPath(new URL('../public/weblapteszt/brand/', import.meta.url));
const HALF = 750, H = 403;
const { data } = await sharp(`${brand}tavern-ceger.png`).ensureAlpha().extract({ left: 749, top: 0, width: HALF, height: H }).raw().toBuffer({ resolveWithObject: true });

// a betűk helye a jobb félen (a keret és a díszek kimaradnak)
const BOARD = [[0, 66], [112, 66], [128, 73], [415, 75], [516, 76], [516, 224], [487, 240], [431, 256], [407, 272], [311, 272], [271, 264], [239, 256], [163, 240], [0, 236]];
const PLAQUE = [[0, 324], [546, 324], [546, 378], [0, 378]];
const inside = (poly, x, y) => {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
};
for (let y = 0; y < H; y++) for (let x = 0; x < HALF; x++) {
  if (inside(BOARD, x + 0.5, y + 0.5)) data.set([8, 7, 7, 255], (y * HALF + x) * 4);
  else if (y > 20 && y < 300 && x < 516) {
    // a régi tábla szürke szemcséi a kitakart rész szélén
    const [r, g, b] = data.subarray((y * HALF + x) * 4);
    if (data[(y * HALF + x) * 4 + 3] > 250 && Math.max(r, g, b) < 95 && Math.max(r, g, b) - Math.min(r, g, b) < 14) data.set([8, 7, 7, 255], (y * HALF + x) * 4);
  } else if (inside(PLAQUE, x + 0.5, y + 0.5)) data.set([2, 2, 2, 255], (y * HALF + x) * 4);
}

const SPLIT = 146; // itt csak az egyenes oldalkeret van
async function board(file, extra) {
  const h = H + extra;
  const out = Buffer.alloc(HALF * 2 * h * 4);
  for (let y = 0; y < h; y++) {
    const sy = y < SPLIT ? y : y < SPLIT + extra ? SPLIT : y - extra;
    for (let x = 0; x < HALF; x++) {
      const px = data.subarray((sy * HALF + x) * 4, (sy * HALF + x) * 4 + 4);
      out.set(px, (y * HALF * 2 + HALF + x) * 4);
      out.set(px, (y * HALF * 2 + HALF - 1 - x) * 4);
    }
  }
  await sharp(out, { raw: { width: HALF * 2, height: h, channels: 4 } }).webp({ quality: 88, alphaQuality: 95, effort: 6 }).toFile(`${brand}${file}`);
}
await board('cegertabla.webp', 0);
await board('cegertabla-magas.webp', 250);
