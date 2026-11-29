// Napi teljes mentés (Vercel Cron, /api/cron/backup): a teljes adatbázis (jelszavak és titkos kulcsok nélkül, lib/dbDump.js)
// egy „tavern-napi-mentes-ÉÉÉÉ-HH-NN.json” fájlba a zárt mentési tárhelyen (lib/backupStore.js). A legutóbbi 30 napi mentés
// marad, a régebbiek törlődnek (a takarítás és a kézi „Mentés most” fájljaihoz nem nyúl). Az Atlasban nincs mentés,
// ezért ez a biztonsági háló egy véletlen törlés vagy hibás írás ellen.
import { buildDbDump } from './dbDump.js';
import { saveBackup, pruneBackups, backupConfigured } from './backupStore.js';
import { logSystemError } from './systemLog.js';

export const DAILY_PREFIX = 'tavern-napi-mentes-';
export const DAILY_KEEP = 30;
const budapestDay = (d = new Date()) => d.toLocaleDateString('sv-SE', { timeZone: 'Europe/Budapest' });

export async function runDailyBackup(db, { now = new Date() } = {}) {
  if (!backupConfigured()) throw new Error('A mentés tárhelye nincs beállítva (BACKUP_BLOB_READ_WRITE_TOKEN), ezért nem készült napi mentés.');
  const name = `${DAILY_PREFIX}${budapestDay(now)}.json`;
  // ha az időzítő egy nap kétszer hívná, ne legyen két egyforma fájl
  const last = (await db.collection('settings').findOne({ _id: 'backup_store' }))?.daily;
  if (last?.name === name) return { skipped: true, name };
  const saved = await saveBackup(db, name, await buildDbDump(db));
  await db.collection('settings').updateOne({ _id: 'backup_store' }, { $set: { daily: { name: saved.name, at: new Date(), bytes: saved.bytes, link: saved.link } } });
  // a régi mentések törlése: ha nem sikerül, a mentés attól még megvan (a hiba a Rendszer oldalon látszik)
  let removed = [];
  try {
    removed = await pruneBackups(db, DAILY_PREFIX, DAILY_KEEP);
  } catch (err) {
    await logSystemError('mentés: régi napi mentések törlése', err);
  }
  return { backup: saved, removed: removed.length };
}
