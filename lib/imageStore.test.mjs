// A képtároló (lib/imageStore.js) a hamis Blob API-val (tests/e2e/fake-imgbb.mjs): feltöltés a kisebb változattal együtt,
// a nem kép elutasítása, a hivatkozások kigyűjtése, és az árva képek törlése (a hivatkozott és a friss kép marad).
import { test, before } from 'node:test';
import assert from 'node:assert/strict';

before(async () => {
  await import('../tests/e2e/fake-imgbb.mjs');
  process.env.BLOB_READ_WRITE_TOKEN = 'vercel_blob_rw_teszt_titok';
  process.env.VERCEL_BLOB_API_URL = 'http://127.0.0.1:25875';
});

const bigJpeg = async () => (await import('sharp')).default({ create: { width: 2000, height: 1500, channels: 3, background: '#336699' } }).jpeg().toBuffer();

test('feltöltés: az eredeti és a kisebb (900 px-es) változat; nem kép elutasítva', async () => {
  const { storeImage } = await import('./imageStore.js');
  const r = await storeImage(await bigJpeg(), { folder: 'weblap' });
  assert.match(r.url, /^https:\/\/teszt\.public\.blob\.vercel-storage\.com\/weblap\/kep-.*-2000x1500-\d+\.jpg$/);
  assert.match(r.thumb, /\/weblap\/kep-kicsi-.*-900x675-\d+\.jpg$/);
  assert.match((await storeImage(Buffer.from('nem kép'))).error, /Csak képet/);
});

test('a hivatkozások kigyűjtése a dokumentumokból (mélyen is)', async () => {
  const { collectImageUrls } = await import('./imageStore.js');
  const u = 'https://abc123.public.blob.vercel-storage.com/weblap/kep-x.jpg';
  const refs = collectImageUrls([{ a: { pictures: [{ picture: { src: u, thumb: `${u}?v=1` } }] } }, { text: `szöveg ${u.replace('kep-x', 'kep-y')} közben` }, { other: 'https://i.ibb.co/x.jpg' }]);
  assert.deepEqual([...refs].sort(), [u, `${u}?v=1`, u.replace('kep-x', 'kep-y')].sort());
});

test('árva képek: a hivatkozás nélküli régi törlődik, a hivatkozott és a friss marad', async () => {
  const { storeImage, pruneOrphanImages } = await import('./imageStore.js');
  const { list } = await import('@vercel/blob');
  const keep = await storeImage(await bigJpeg(), { folder: 'galeria' });
  const all = (await list()).blobs.map(b => b.url);
  const refs = new Set([keep.url, keep.thumb]);
  // „most”: a képek még frissek, semmi nem törlődik
  assert.equal(await pruneOrphanImages(refs), 0);
  // 3 nap múlva: minden hivatkozás nélküli törlődik, a hivatkozott marad
  const removed = await pruneOrphanImages(refs, { now: Date.now() + 3 * 86400000 });
  const left = (await list()).blobs.map(b => b.url);
  assert.equal(removed, all.length - 2);
  assert.deepEqual(left.sort(), [keep.url, keep.thumb].sort());
});

test('beállítás nélkül nem tölt fel és nem töröl', async () => {
  const { storeImage, pruneOrphanImages } = await import('./imageStore.js');
  const t = process.env.BLOB_READ_WRITE_TOKEN;
  delete process.env.BLOB_READ_WRITE_TOKEN;
  try {
    assert.match((await storeImage(Buffer.from('x'))).error, /nincs beállítva/);
    assert.equal(await pruneOrphanImages(new Set()), 0);
  } finally { process.env.BLOB_READ_WRITE_TOKEN = t; }
});
