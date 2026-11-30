// A biztonsági mentések tárhelye: zárt (privát) Vercel Blob tárhely, „tavern-mentesek” (Frankfurt, 2026-11-29 óta, a
// Google Drive helyett: a tulajdonos magán Google-fiókjához nincs adatfeldolgozói szerződés, a Vercelé ezt is lefedi).
// A napi teljes mentés (lib/dailyBackup.js), a heti takarítás előtti mentés (lib/cleanup.js) és a Rendszer oldal „Mentés most”
// gombja ide ment. A fájlok nem nyilvánosak: csak a kulccsal tölthetők le (a Rendszer oldalon a tulajdonosnak:
// /api/admin-backup?letolt=<útvonal>).
// Beállítás: BACKUP_BLOB_READ_WRITE_TOKEN (a tárhely bekötésekor a Vercel adja, „BACKUP_BLOB” előtaggal, hogy a képek
// tárhelyének BLOB_READ_WRITE_TOKEN-jével ne ütközzön). Állapot: settings.backup_store (last, error).
import { put, list, del, get } from '@vercel/blob';
import { dumpToText } from './dbDump.js';

const STATE = 'backup_store';
const FOLDER = 'mentesek/';
const token = () => process.env.BACKUP_BLOB_READ_WRITE_TOKEN;
export const backupConfigured = () => !!token();

// Egy JSON-mentés feltöltése. Visszaad: { name, pathname, bytes, link }. Hibánál kivételt dob (érthető szöveggel).
export async function saveBackup(db, name, data) {
  const settings = db.collection('settings');
  if (!backupConfigured()) throw new Error('A mentés tárhelye nincs beállítva (BACKUP_BLOB_READ_WRITE_TOKEN).');
  try {
    const content = dumpToText(data); // EJSON: a dátum és az azonosító típusa is megmarad (lib/dbDump.js)
    const res = await put(`${FOLDER}${name}`, content, { access: 'private', token: token(), contentType: 'application/json', addRandomSuffix: false, allowOverwrite: true });
    const saved = { name, pathname: res.pathname, bytes: Buffer.byteLength(content), link: `/api/admin-backup?letolt=${encodeURIComponent(res.pathname)}` };
    await settings.updateOne({ _id: STATE }, { $set: { last: { ...saved, at: new Date() }, error: null } }, { upsert: true });
    return saved;
  } catch (err) {
    const message = `A mentés nem sikerült (${String(err?.message || err).slice(0, 160)}).`;
    await settings.updateOne({ _id: STATE }, { $set: { error: { at: new Date(), message } } }, { upsert: true });
    throw new Error(message);
  }
}

// Az adott előtagú mentések közül csak a legutóbbi `keep` marad (a név végén a dátum áll), és `before` (Date) megadásakor
// a név szerinti dátumuk alapján az ennél régebbiek is törlődnek. Más előtagú mentéshez nem nyúl. Visszaad: a törölt nevek.
export async function pruneBackups(db, prefix, keep = Infinity, { before = null } = {}) {
  if (!backupConfigured()) return [];
  const files = [];
  let cursor;
  do {
    const page = await list({ prefix: `${FOLDER}${prefix}`, cursor, limit: 1000, token: token() });
    files.push(...page.blobs);
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
  const nameOf = (b) => b.pathname.slice(FOLDER.length);
  files.sort((a, b) => nameOf(a).localeCompare(nameOf(b)));
  const dateOf = (b) => /(\d{4}-\d{2}-\d{2})/.exec(nameOf(b).slice(prefix.length))?.[1] || null;
  const cutoff = before ? before.toISOString().slice(0, 10) : null;
  const remove = files.filter((b, i) => i < files.length - keep || (cutoff && dateOf(b) && dateOf(b) < cutoff));
  if (remove.length) await del(remove.map(b => b.url), { token: token() });
  return remove.map(nameOf);
}

// Egy mentés letöltése (a Rendszer oldalnak, csak a tulajdonos): { stream, contentType, size } vagy null
export async function downloadBackup(pathname) {
  if (!backupConfigured() || typeof pathname !== 'string' || !pathname.startsWith(FOLDER) || pathname.includes('..')) return null;
  const res = await get(pathname, { access: 'private', token: token() });
  return res ? { stream: res.stream, contentType: res.blob?.contentType || 'application/json' } : null;
}

// A Rendszer oldalnak: { configured, last: { at, name, link, bytes } | null, error: { at, message } | null }
export async function backupStatus(db) {
  const st = await db.collection('settings').findOne({ _id: STATE });
  return { configured: backupConfigured(), last: st?.last || null, error: st?.error || null };
}
