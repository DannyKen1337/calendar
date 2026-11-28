// Napi teljes mentés a Google Drive-ra (Vercel Cron, /api/cron/backup): a teljes adatbázis (jelszavak és titkos kulcsok
// nélkül, lib/dbDump.js) egy „tavern-napi-mentes-ÉÉÉÉ-HH-NN.json” fájlba a mentési mappában. A legutóbbi 30 napi mentés
// marad, a régebbiek törlődnek (a takarítás és a kézi „Mentés most” fájljaihoz nem nyúl). Az Atlasban nincs mentés,
// ezért ez a biztonsági háló egy véletlen törlés vagy hibás írás ellen.
import { buildDbDump } from './dbDump.js';
import { saveToDrive, pruneDriveBackups, driveConfigured } from './googleDrive.js';
import { logSystemError } from './systemLog.js';

export const DAILY_PREFIX = 'tavern-napi-mentes-';
export const DAILY_KEEP = 30;
const budapestDay = (d = new Date()) => d.toLocaleDateString('sv-SE', { timeZone: 'Europe/Budapest' });

export async function runDailyBackup(db, { fetchFn = fetch, now = new Date() } = {}) {
  if (!driveConfigured()) throw new Error('A Google Drive-mentés nincs beállítva (lásd docs/google-drive.md), ezért nem készült napi mentés.');
  const name = `${DAILY_PREFIX}${budapestDay(now)}.json`;
  // ha az időzítő egy nap kétszer hívná, ne legyen két egyforma fájl
  const last = (await db.collection('settings').findOne({ _id: 'drive_backup' }))?.daily;
  if (last?.name === name) return { skipped: true, name };
  const saved = await saveToDrive(db, name, await buildDbDump(db), { fetchFn });
  await db.collection('settings').updateOne({ _id: 'drive_backup' }, { $set: { daily: { name: saved.name, at: new Date(), bytes: saved.bytes, link: saved.link } } });
  // a régi mentések törlése: ha nem sikerül, a mentés attól még megvan (a hiba a Rendszer oldalon látszik)
  let removed = [];
  try {
    removed = await pruneDriveBackups(db, DAILY_PREFIX, DAILY_KEEP, { fetchFn });
  } catch (err) {
    await logSystemError('Drive: régi napi mentések törlése', err);
  }
  return { backup: saved, removed: removed.length };
}
