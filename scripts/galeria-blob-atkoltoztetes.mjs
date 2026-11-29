#!/usr/bin/env node
// Egy Galéria-album átköltöztetése az ImgBB-ről a Vercel Blobra, és a képek szűkítése a kiválasztottakra (albumonként
// legfeljebb 10 kép, a tulajdonosok döntése, 2026-11-29). A kiválasztott képek eredetijét letölti, feltölti a Blobra
// (a kisebb, 900 px-es változattal együtt, mint a lib/imageStore.js), és az albumban csak ezek maradnak, a megadott
// sorrendben (a felirat, az alt szöveg és a kivágás megmarad). A weboldal élő („site”) és előnézeti („draft”) tartalmát is
// frissíti. Az ImgBB-n a képek megmaradnak (onnan a fiókból kézzel törölhetők).
//
//   node scripts/galeria-blob-atkoltoztetes.mjs <beállítófájl> <adatbázis> <album címe> <sorszámok, vesszővel>
//   pl.: node scripts/galeria-blob-atkoltoztetes.mjs "%APPDATA%\TavernTeszt\env" TavernTeszt Pokeween 2,3,14,22,9,4,36,21,38,13
//
// A beállítófájlban: MONGODB_URI és BLOB_READ_WRITE_TOKEN (a cél tárhely kulcsa: tesztkörnyezetben a teszt tárhelyé!).
// A sorszám az album jelenlegi sorrendje szerinti (1-től).
import fs from 'node:fs';
import { MongoClient } from 'mongodb';
import { put } from '@vercel/blob';
import sharp from 'sharp';

const [envFile, dbName, albumTitle, nums] = process.argv.slice(2);
if (!envFile || !dbName || !albumTitle || !nums) { console.error('Használat: node scripts/galeria-blob-atkoltoztetes.mjs <beállítófájl> <adatbázis> <album címe> <sorszámok>'); process.exit(1); }
const env = Object.fromEntries(fs.readFileSync(envFile, 'utf8').replace(/^﻿/, '').split(/\r?\n/).filter(l => /^[A-Z_]+=/.test(l)).map(l => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim().replace(/^"|"$/g, '')]));
const token = env.BLOB_READ_WRITE_TOKEN;
if (!env.MONGODB_URI || !token) { console.error('Hiányzik a MONGODB_URI vagy a BLOB_READ_WRITE_TOKEN a beállítófájlból.'); process.exit(1); }
const picks = nums.split(',').map(s => Number(s.trim())).filter(Boolean);
if (!picks.length || picks.length > 10) { console.error('1–10 sorszám kell.'); process.exit(1); }

const download = async (url) => {
  for (let i = 0; i < 4; i++) {
    try { const r = await fetch(url, { signal: AbortSignal.timeout(30000) }); if (r.ok) return Buffer.from(await r.arrayBuffer()); } catch { /* újra */ }
  }
  throw new Error(`nem tölthető le: ${url}`);
};
const opts = { access: 'public', addRandomSuffix: true, cacheControlMaxAge: 31536000, token };

const client = await MongoClient.connect(env.MONGODB_URI);
const col = client.db(dbName).collection('website_content');
const site = await col.findOne({ _id: 'site' });
const album = site?.albums?.albums?.find(a => a.title === albumTitle);
if (!album) { console.error(`Nincs ilyen album az élő tartalomban: ${albumTitle}`); process.exit(1); }
const chosen = picks.map(n => album.pictures[n - 1]).filter(Boolean);
if (chosen.length !== picks.length) { console.error(`Az albumban ${album.pictures.length} kép van, a sorszámok közül valamelyik nem létezik.`); process.exit(1); }

const moved = [];
for (const [i, p] of chosen.entries()) {
  const src = p.picture.src;
  const isBlob = /\.public\.blob\.vercel-storage\.com\//.test(src);
  let picture = p.picture;
  if (!isBlob) {
    const buf = await download(src);
    const meta = await sharp(buf).metadata();
    const ext = meta.format === 'png' ? 'png' : 'jpg';
    const main = await put(`galeria/kep.${ext}`, buf, { ...opts, contentType: ext === 'png' ? 'image/png' : 'image/jpeg' });
    let thumb;
    if (Math.max(meta.width || 0, meta.height || 0) > 900) {
      const small = await sharp(buf).autoOrient().resize({ width: 900, height: 900, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 80 }).toBuffer();
      thumb = (await put('galeria/kep-kicsi.jpg', small, { ...opts, contentType: 'image/jpeg' })).url;
    }
    picture = { ...p.picture, src: main.url, ...(thumb ? { thumb } : {}) };
    if (!thumb) delete picture.thumb;
  }
  moved.push({ ...p, picture });
  console.log(`${i + 1}/${chosen.length}: ${picks[i]}. kép ${isBlob ? '(már a Blobon)' : '→ Blob'}`);
}

// az élő és (ha van) az előnézeti tartalomban is
for (const id of ['site', 'draft']) {
  const doc = await col.findOne({ _id: id });
  const at = doc?.albums?.albums?.findIndex(a => a.title === albumTitle) ?? -1;
  if (at < 0) continue;
  await col.updateOne({ _id: id }, { $set: { [`albums.albums.${at}.pictures`]: moved } });
  console.log(`${id}: az albumban ${moved.length} kép (korábban ${doc.albums.albums[at].pictures.length})`);
}
await client.close();
