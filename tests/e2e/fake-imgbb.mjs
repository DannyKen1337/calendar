// Tesztszerverhez (a next dev folyamatba töltve, NODE_OPTIONS --import): a képfeltöltés ál-tárhelyei, a termékkód változatlan.
//  - Vercel Blob (a mostani tárhely, lib/imageStore.js): hamis Blob API a 25875-ös porton (VERCEL_BLOB_API_URL-t a
//    server.mjs állítja); a feltöltött kép 1,5 mp után „kész”, a címe https://teszt.public.blob.vercel-storage.com/...,
//    a végén a kép adataival: ...-<sorszám>-<szélesség>x<magasság>-<bájt>.<jpg|png> (a tömörítés teszteléséhez); a kép
//    tartalmát a szerveroldali fetch visszaadja (képszerkesztés). Listázás és törlés is (a heti takarítás árva képeihez).
//  - a régi ImgBB-s képek (https://i.ibb.co/fake/...) letöltésekor egy 300 × 200-as JPEG jön (bal fele piros, jobb fele kék).
import http from 'node:http';
import sharp from 'sharp';

const real = globalThis.fetch;
let n = 0;
let sample = null;
const sampleJpeg = async () => {
  if (!sample) {
    const left = await sharp({ create: { width: 150, height: 200, channels: 3, background: '#ff0000' } }).png().toBuffer();
    sample = await sharp({ create: { width: 300, height: 200, channels: 3, background: '#0000ff' } }).composite([{ input: left, left: 0, top: 0 }]).jpeg().toBuffer();
  }
  return sample;
};

// a hamis Blob tárhely: url → { body, contentType, uploadedAt, pathname }
const BLOB_HOST = 'https://teszt.public.blob.vercel-storage.com/';
const blobs = new Map();
globalThis.__FAKE_BLOBS__ = blobs;
const server = http.createServer((req, res) => {
  const chunks = [];
  req.on('data', c => chunks.push(c));
  req.on('end', async () => {
    const send = (status, json) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(json));
    const u = new URL(req.url, 'http://x');
    if (u.pathname !== '/__file' && !/^Bearer vercel_blob_rw_/.test(req.headers.authorization || '')) return send(403, { error: { code: 'forbidden', message: 'no token' } });
    if (req.method === 'PUT') {
      await new Promise(r => setTimeout(r, 1500));
      const body = Buffer.concat(chunks);
      const pathname = u.searchParams.get('pathname') || 'kep.jpg';
      const ext = (/\.(\w+)$/.exec(pathname)?.[1] || 'jpg').toLowerCase();
      let dims = '0x0';
      try { const m = await sharp(body).metadata(); dims = `${m.width}x${m.height}`; } catch { /* nem kép */ }
      const name = `${pathname.replace(/\.\w+$/, '')}-${Date.now()}-${++n}-${dims}-${body.length}.${ext}`;
      const url = BLOB_HOST + name;
      const contentType = req.headers['x-content-type'] || 'application/octet-stream';
      blobs.set(url, { body, contentType, uploadedAt: new Date(), pathname: name });
      return send(200, { url, downloadUrl: `${url}?download=1`, pathname: name, contentType, contentDisposition: 'inline', etag: `"${n}"` });
    }
    if (req.method === 'GET' && u.pathname === '/__file') {
      const b = blobs.get(u.searchParams.get('url'));
      return b ? res.writeHead(200, { 'content-type': b.contentType }).end(b.body) : send(404, {});
    }
    if (req.method === 'GET') {
      const list = [...blobs.entries()].map(([url, b]) => ({ url, downloadUrl: url, pathname: b.pathname, size: b.body.length, uploadedAt: b.uploadedAt.toISOString(), etag: '"x"' }));
      return send(200, { blobs: list, hasMore: false });
    }
    if (req.method === 'POST' && u.pathname === '/delete') {
      const { urls = [] } = JSON.parse(Buffer.concat(chunks).toString() || '{}');
      for (const url of urls) blobs.delete(url);
      return send(200, {});
    }
    send(404, { error: { code: 'not_found', message: 'ismeretlen' } });
  });
});
// a next dev több folyamatot indít: csak az első nyitja meg a portot, a többi ezt használja (HTTP-n)
server.on('error', () => {});
server.listen(25875, '127.0.0.1');
server.unref();

globalThis.fetch = async (url, opts) => {
  const u = String(url);
  if (u.startsWith(BLOB_HOST)) {
    return real(`http://127.0.0.1:25875/__file?url=${encodeURIComponent(u.split('?')[0])}`);
  }
  if (u.startsWith('https://i.ibb.co/fake/')) return new Response(await sampleJpeg(), { headers: { 'content-type': 'image/jpeg' } });
  return real(url, opts);
};
