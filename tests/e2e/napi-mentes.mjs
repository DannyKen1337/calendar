// Napi teljes mentés a zárt mentési tárhelyre (/api/cron/backup, lib/dailyBackup.js, lib/backupStore.js): a teljes adatbázis
// jelszavak nélkül egy „mentesek/tavern-napi-mentes-ÉÉÉÉ-HH-NN.json” fájlba; a legutóbbi 30 napi mentés marad, a régebbiek
// törlődnek, a takarítás és a kézi mentés fájljaihoz nem nyúl. Egy nap csak egyszer ment. A futás a Rendszer oldalon látszik.
// Hamis zárt Blob-tárhellyel (tests/e2e/fake-blob.mjs, a run.mjs levelezős körében: VERCEL_BLOB_API_URL a 25876-os portra).
import { openDb, token, ok, summary, BASE } from './lib.mjs';
import { startBlob } from './fake-blob.mjs';

const { client, db } = await openDb();
const owner = (await db.collection('users').insertOne({ username: 'NapiTulaj', email: 'nt@x.hu', password: 'napi-titkos-hash', role: 'owner', lastSeenChangelog: '9999' })).insertedId;
const tok = await token(owner, 'NapiTulaj', 'owner');
await db.collection('tournaments').insertOne({ name: 'Mentendő verseny', date: '2026-12-01T18:00', category: 'Pokémon TCG', store: 'debrecen', max_players: 8, current_players: 0, is_open: true });

const cron = (auth = 'Bearer e2e-cron-titok') => fetch(`${BASE}/api/cron/backup`, { headers: { Authorization: auth } });
const blob = await startBlob(25876, { host: 'https://mentes.private.blob.vercel-storage.com/' });
const daily = () => blob.files().filter(f => f.name.startsWith('tavern-napi-mentes-')).map(f => f.name).sort();
try {
  ok((await cron('Bearer rossz')).status === 401, 'kulcs nélkül nem fut');

  // a tárhelyen már 31 régi napi mentés, egy takarítási és egy kézi mentés van
  await db.collection('settings').deleteOne({ _id: 'backup_store' });
  for (let i = 1; i <= 31; i++) blob.add(`mentesek/tavern-napi-mentes-2025-${String(Math.ceil(i / 28) + 9).padStart(2, '0')}-${String(((i - 1) % 28) + 1).padStart(2, '0')}.json`);
  blob.add('mentesek/tavern-takaritas-2025-01-06.json');
  blob.add('mentesek/tavern-teljes-mentes-2025-01-01-10-00.json');

  const r1 = await cron();
  const j1 = await r1.json();
  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Budapest' });
  ok(r1.status === 200 && j1.backup?.name === `tavern-napi-mentes-${today}.json`, `napi mentés a mai dátummal (${j1.backup?.name})`);
  const saved = blob.files().find(f => f.name === j1.backup?.name);
  ok(saved?.pathname === `mentesek/${j1.backup?.name}` && saved.json?.tournaments?.some(t => t.name === 'Mentendő verseny') && saved.json?.users?.some(u => u.username === 'NapiTulaj'), 'a teljes adatbázis a zárt tárhely „mentesek/” mappájába');
  ok(!JSON.stringify(saved?.json || {}).includes('napi-titkos-hash'), 'a jelszó nincs a mentésben');
  const d = daily();
  ok(d.length === 30 && j1.removed === 2 && !d.includes('tavern-napi-mentes-2025-10-01.json') && !d.includes('tavern-napi-mentes-2025-10-02.json'), `a legutóbbi 30 napi mentés marad, a 2 legrégebbi törlődött (${d.length})`);
  ok(blob.files().some(f => f.name === 'tavern-takaritas-2025-01-06.json') && blob.files().some(f => f.name === 'tavern-teljes-mentes-2025-01-01-10-00.json'), 'a takarítás és a kézi mentés fájljai megmaradnak');

  // ugyanazon a napon még egyszer: nem készül második fájl
  const count = blob.files().length;
  const j2 = await (await cron()).json();
  ok(j2.skipped === true && blob.files().length === count, 'egy nap csak egyszer ment');

  // feltöltési hiba: a futás hibás, a Rendszer oldalon látszik
  await db.collection('settings').updateOne({ _id: 'backup_store' }, { $unset: { daily: '' } });
  blob.state.mode = 'fail';
  ok((await cron()).status === 500, 'sikertelen feltöltésnél hibával áll le');
  const sys = await (await fetch(`${BASE}/api/admin-system`, { headers: { Cookie: `tavern_session=${tok}` } })).json();
  const job = sys.jobs?.find(j => j.job === 'backup');
  ok(job && job.status === 'error' && /mentés nem sikerült/i.test(job.lastRun?.error || ''), `a Rendszer oldalon: Napi mentés, hibával (${job?.status}, ${job?.lastRun?.error})`);
  const integ = sys.integrations?.find(i => i.key === 'drive');
  ok(integ && /zárt Vercel-tárhely/.test(integ.label), `a Rendszer oldal a zárt tárhelyet mutatja (${integ?.label})`);
  blob.state.mode = 'ok';

  // a mentés letöltése: csak a tulajdonos, csak a mentések mappájából
  ok((await fetch(`${BASE}/api/admin-backup?letolt=${encodeURIComponent(saved?.pathname || '')}`)).status === 403, 'letöltés belépés nélkül: tiltva');
  ok((await fetch(`${BASE}/api/admin-backup?letolt=${encodeURIComponent('../titok.json')}`, { headers: { Cookie: `tavern_session=${tok}` } })).status === 404, 'a mentések mappáján kívül nem tölt le');
} finally {
  await blob.close(); await client.close(); summary();
}
