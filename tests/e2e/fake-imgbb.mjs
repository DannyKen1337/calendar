// Tesztszerverhez (a next dev folyamatba töltve, NODE_OPTIONS --import): a képfeltöltés ál-tárhelye, a termékkód változatlan.
//  - Vercel Blob (a mostani tárhely, lib/imageStore.js): hamis Blob API a 25875-ös porton (tests/e2e/fake-blob.mjs;
//    VERCEL_BLOB_API_URL-t a server.mjs állítja); a feltöltés 1,5 mp után „kész”, a címe
//    https://teszt.public.blob.vercel-storage.com/..., a végén a kép adataival: ...-<sorszám>-<szélesség>x<magasság>-<bájt>.<jpg|png>
//    (a tömörítés teszteléséhez); a kép tartalmát a szerveroldali fetch visszaadja (képszerkesztés).
//  - a régi ImgBB-s képek (https://i.ibb.co/fake/...) letöltésekor egy 300 × 200-as JPEG jön (bal fele piros, jobb fele kék).
// A next dev több folyamatot indít: csak az első nyitja meg a portot, a többi HTTP-n ugyanazt használja.
import sharp from 'sharp';
import { startBlob } from './fake-blob.mjs';

const real = globalThis.fetch;
let sample = null;
const sampleJpeg = async () => {
  if (!sample) {
    const left = await sharp({ create: { width: 150, height: 200, channels: 3, background: '#ff0000' } }).png().toBuffer();
    sample = await sharp({ create: { width: 300, height: 200, channels: 3, background: '#0000ff' } }).composite([{ input: left, left: 0, top: 0 }]).jpeg().toBuffer();
  }
  return sample;
};

const BLOB_HOST = 'https://teszt.public.blob.vercel-storage.com/';
startBlob(25875, { host: BLOB_HOST, delayMs: 1500, sharp }).then(f => f.server.unref()).catch(() => { /* már fut egy másik folyamatban */ });

globalThis.fetch = async (url, opts) => {
  const u = String(url);
  if (u.startsWith(BLOB_HOST)) return real(`http://127.0.0.1:25875/__file?url=${encodeURIComponent(u.split('?')[0])}`);
  if (u.startsWith('https://i.ibb.co/fake/')) return new Response(await sampleJpeg(), { headers: { 'content-type': 'image/jpeg' } });
  return real(url, opts);
};
