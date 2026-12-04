// Hamis Vercel Blob API a tesztekhez (a @vercel/blob SDK a VERCEL_BLOB_API_URL-re küld): feltöltés (PUT), listázás (GET,
// prefix szerint), törlés (POST /delete), és a fájlok tartalma (GET /__file?url=). A tesztfájl indítja (startBlob), vagy a
// tesztszerverbe töltött fake-imgbb.mjs (a képekhez).
//   host: a visszaadott címek eleje (nyilvános: https://teszt.public.blob.vercel-storage.com/, zárt: …private…)
//   state.mode: 'ok' | 'fail' (a feltöltés 500-at ad)
// Véletlen végződésnél (x-add-random-suffix) a név végére a kép adatai kerülnek: ...-<idő>-<sorszám>-<szélesség>x<magasság>-<bájt>.<kiterjesztés>
// (a képek tesztjeihez); nélküle a név pontosan a megadott útvonal (a mentéseknél felülírható).
import http from 'node:http';

export async function startBlob(port, { host = 'https://teszt.public.blob.vercel-storage.com/', delayMs = 0, sharp = null } = {}) {
  const state = { mode: 'ok', blobs: new Map(), n: 0 };
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', c => chunks.push(c));
    req.on('end', async () => {
      const send = (status, json) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(json));
      const u = new URL(req.url, 'http://x');
      if (u.pathname === '/__file') {
        const b = state.blobs.get(u.searchParams.get('url'));
        return b ? res.writeHead(200, { 'content-type': b.contentType }).end(b.body) : send(404, {});
      }
      if (!/^Bearer vercel_blob_rw_/.test(req.headers.authorization || '')) return send(403, { error: { code: 'forbidden', message: 'no token' } });
      if (req.method === 'PUT') {
        if (delayMs) await new Promise(r => setTimeout(r, delayMs));
        // nem ismételhető hiba (az 5xx-et az SDK hosszan újrapróbálná)
        if (state.mode === 'fail') return send(400, { error: { code: 'bad_request', message: 'szerverhiba' } });
        const body = Buffer.concat(chunks);
        const pathname = u.searchParams.get('pathname') || 'fajl';
        const random = !/^(0|false)$/i.test(String(req.headers['x-add-random-suffix'] ?? '1'));
        let name = pathname;
        if (random) {
          const ext = (/\.(\w+)$/.exec(pathname)?.[1] || 'bin').toLowerCase();
          let dims = '0x0';
          if (sharp) { try { const m = await sharp(body).metadata(); dims = `${m.width}x${m.height}`; } catch { /* nem kép */ } }
          name = `${pathname.replace(/\.\w+$/, '')}-${Date.now()}-${++state.n}-${dims}-${body.length}.${ext}`;
        }
        const url = host + name;
        const contentType = req.headers['x-content-type'] || 'application/octet-stream';
        state.blobs.set(url, { body, contentType, uploadedAt: new Date(), pathname: name });
        return send(200, { url, downloadUrl: `${url}?download=1`, pathname: name, contentType, contentDisposition: 'inline', etag: `"${state.n}"` });
      }
      if (req.method === 'GET') {
        const prefix = u.searchParams.get('prefix') || '';
        const blobs = [...state.blobs.entries()].filter(([, b]) => b.pathname.startsWith(prefix))
          .map(([url, b]) => ({ url, downloadUrl: url, pathname: b.pathname, size: b.body.length, uploadedAt: b.uploadedAt.toISOString(), etag: '"x"' }));
        return send(200, { blobs, hasMore: false });
      }
      if (req.method === 'POST' && u.pathname === '/delete') {
        const { urls = [] } = JSON.parse(Buffer.concat(chunks).toString() || '{}');
        for (const u of urls) for (const key of [u, host + u]) state.blobs.delete(key); // cím vagy útvonal szerint
        return send(200, {});
      }
      send(404, { error: { code: 'not_found', message: 'ismeretlen' } });
    });
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, '127.0.0.1', resolve); });
  // a mentések nevei (a „mentesek/” után) és tartalma (JSON)
  const files = () => [...state.blobs.values()].map(b => ({ name: b.pathname.replace(/^mentesek\//, ''), pathname: b.pathname, json: (() => { try { return JSON.parse(b.body.toString()); } catch { return null; } })() }));
  const add = (pathname, uploadedAt = new Date()) => state.blobs.set(host + pathname, { body: Buffer.from('{}'), contentType: 'application/json', uploadedAt, pathname });
  return { state, files, add, server, close: () => new Promise(r => server.close(r)) };
}
