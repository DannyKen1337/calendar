// A feltöltött képek tárhelye: Vercel Blob (2026-11-29 óta, az ImgBB helyett: a Vercel adatfeldolgozói szerződése ezt is
// lefedi, a tárhely Frankfurtban van). A weblap szerkesztője (Galéria, Főoldali fotók, Hírek, képszerkesztés) és a naptár
// eseményképei is ezt használják. Beállítás: BLOB_READ_WRITE_TOKEN (élesben a „tavern-kepek”, a helyi tesztkörnyezetben a
// „tavern-kepek-teszt” tárhely kulcsa; a Vercel a tárhely bekötésekor adja).
// Minden képhez egy kisebb változat is készül (a hosszabbik oldal legfeljebb 900 px, a Galéria rácsába); a fájlnevek
// véletlen végződést kapnak, személyes adat nincs bennük.
// Az árva képeket (amelyekre már semmi nem hivatkozik) a heti takarítás törli: pruneOrphanImages.
import { put, list, del } from '@vercel/blob';

export const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
export const blobOn = () => !!process.env.BLOB_READ_WRITE_TOKEN;
const THUMB_SIZE = 900;
const TYPES = { jpeg: ['image/jpeg', 'jpg'], png: ['image/png', 'png'], webp: ['image/webp', 'webp'], gif: ['image/gif', 'gif'], avif: ['image/avif', 'avif'], heif: ['image/heic', 'heic'] };

// a Vercel Blob nyilvános képcíme (a régi ImgBB-s képek is szerkeszthetők maradnak, amíg át nem költöznek)
export const BLOB_IMAGE = /^https:\/\/[a-z0-9]+\.public\.blob\.vercel-storage\.com\/[\w./%-]+$/i;
export const isStoredImage = (url) => typeof url === 'string' && (BLOB_IMAGE.test(url) || /^https:\/\/i\.ibb\.co\/[\w./%-]+$/.test(url));

// Egy kép feltöltése. input: File / Blob / Buffer. folder: 'weblap' | 'esemenyek' | …
// Visszaad: { url, thumb? } vagy { error }
export async function storeImage(input, { folder = 'kepek' } = {}) {
  if (!blobOn()) return { error: 'A képfeltöltés nincs beállítva (BLOB_READ_WRITE_TOKEN).' };
  try {
    const buf = Buffer.isBuffer(input) ? input : Buffer.from(await input.arrayBuffer());
    if (!buf.length) return { error: 'Üres fájl.' };
    if (buf.length > MAX_IMAGE_BYTES) return { error: 'A kép legfeljebb 4 MB lehet.' };
    const sharp = (await import('sharp')).default;
    const meta = await sharp(buf).metadata().catch(() => null);
    const kind = meta && TYPES[meta.format];
    if (!kind) return { error: 'Csak képet lehet feltölteni (JPG, PNG, WebP, GIF, HEIC, AVIF).' };
    const [contentType, ext] = kind;
    const opts = { access: 'public', addRandomSuffix: true, cacheControlMaxAge: 31536000 };
    const main = await put(`${folder}/kep.${ext}`, buf, { ...opts, contentType });
    // kisebb változat a rácsba (csak ha a kép ennél nagyobb; a GIF animáció miatt marad egyben)
    let thumb = null;
    if (meta.format !== 'gif' && Math.max(meta.width || 0, meta.height || 0) > THUMB_SIZE) {
      const small = await sharp(buf).autoOrient().resize({ width: THUMB_SIZE, height: THUMB_SIZE, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 80 }).toBuffer();
      thumb = (await put(`${folder}/kep-kicsi.jpg`, small, { ...opts, contentType: 'image/jpeg' })).url;
    }
    return { url: main.url, ...(thumb ? { thumb } : {}) };
  } catch (err) {
    console.error('képfeltöltés (Blob):', err);
    return { error: 'Nem sikerült feltölteni a képet. Próbáld újra.' };
  }
}

// Az árva képek törlése: a tárhely képei közül azok, amelyekre a megadott hivatkozások közül egyik sem mutat, és
// legalább `minAgeMs` régiek (a frissen feltöltött, még el nem mentett kép ne vesszen el). referenced: Set<string> (URL-ek).
// Visszaad: a törölt képek száma.
export async function pruneOrphanImages(referenced, { minAgeMs = 2 * 86400000, now = Date.now() } = {}) {
  if (!blobOn()) return 0;
  const orphans = [];
  let cursor;
  do {
    const page = await list({ cursor, limit: 1000 });
    for (const b of page.blobs) {
      if (!referenced.has(b.url) && now - new Date(b.uploadedAt).getTime() > minAgeMs) orphans.push(b.url);
    }
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
  for (let i = 0; i < orphans.length; i += 100) await del(orphans.slice(i, i + 100));
  return orphans.length;
}

// Az adatbázis képhivatkozásai (a tárhely nyilvános címei) a dokumentumokból: minden olyan szöveg, ami Blob-kép címe
export function collectImageUrls(docs, into = new Set()) {
  const walk = (v) => {
    if (typeof v === 'string') { const m = v.match(/https:\/\/[a-z0-9]+\.public\.blob\.vercel-storage\.com\/[^\s"')<>]+/gi); if (m) m.forEach(u => into.add(u)); }
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === 'object' && !(v instanceof Date)) Object.values(v).forEach(walk);
  };
  walk(docs);
  return into;
}
