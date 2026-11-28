// Napi teljes mentés a Google Drive-ra (/api/cron/backup, lib/dailyBackup.js): a teljes adatbázis jelszavak nélkül egy
// „tavern-napi-mentes-ÉÉÉÉ-HH-NN.json” fájlba; a legutóbbi 30 napi mentés marad, a régebbiek törlődnek, a takarítás és a
// kézi mentés fájljaihoz nem nyúl. Egy nap csak egyszer ment. A futás a Rendszer oldalon látszik. Hamis Google-szerverrel.
import { openDb, token, ok, summary, BASE } from './lib.mjs';
import { startGdrive } from './fake-gdrive.mjs';

const { client, db } = await openDb();
const owner = (await db.collection('users').insertOne({ username: 'NapiTulaj', email: 'nt@x.hu', password: 'napi-titkos-hash', role: 'owner', lastSeenChangelog: '9999' })).insertedId;
const tok = await token(owner, 'NapiTulaj', 'owner');
await db.collection('tournaments').insertOne({ name: 'Mentendő verseny', date: '2026-12-01T18:00', category: 'Pokémon TCG', store: 'debrecen', max_players: 8, current_players: 0, is_open: true });

const cron = (auth = 'Bearer e2e-cron-titok') => fetch(`${BASE}/api/cron/backup`, { headers: { Authorization: auth } });
const gd = await startGdrive();
try {
  ok((await cron('Bearer rossz')).status === 401, 'kulcs nélkül nem fut');

  // a mappában már 31 régi napi mentés, egy takarítási és egy kézi mentés van
  gd.state.folders.push({ id: 'mentesek', name: 'Tavern naptár – mentések' });
  await db.collection('settings').updateOne({ _id: 'drive_backup' }, { $set: { folderId: 'mentesek' }, $unset: { daily: '' } }, { upsert: true });
  for (let i = 1; i <= 31; i++) gd.state.files.push({ id: `regi${i}`, name: `tavern-napi-mentes-2025-${String(Math.ceil(i / 28) + 9).padStart(2, '0')}-${String(((i - 1) % 28) + 1).padStart(2, '0')}.json`, parent: 'mentesek', content: {} });
  gd.state.files.push({ id: 'tak', name: 'tavern-takaritas-2025-01-06.json', parent: 'mentesek', content: {} }, { id: 'kezi', name: 'tavern-teljes-mentes-2025-01-01-10-00.json', parent: 'mentesek', content: {} });

  const r1 = await cron();
  const j1 = await r1.json();
  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Budapest' });
  ok(r1.status === 200 && j1.backup?.name === `tavern-napi-mentes-${today}.json`, `napi mentés a mai dátummal (${j1.backup?.name})`);
  const saved = gd.state.files.find(f => f.name === j1.backup?.name);
  ok(saved?.parent === 'mentesek' && saved.content.tournaments?.some(t => t.name === 'Mentendő verseny') && saved.content.users?.some(u => u.username === 'NapiTulaj'), 'a teljes adatbázis a meglévő mentési mappába');
  ok(!JSON.stringify(saved?.content || {}).includes('napi-titkos-hash'), 'a jelszó nincs a mentésben');
  const daily = gd.state.files.filter(f => f.name.startsWith('tavern-napi-mentes-'));
  ok(daily.length === 30 && j1.removed === 2 && gd.state.deleted?.join() === 'tavern-napi-mentes-2025-10-01.json,tavern-napi-mentes-2025-10-02.json', `a legutóbbi 30 napi mentés marad, a 2 legrégebbi törlődött (${gd.state.deleted?.join(', ')})`);
  ok(gd.state.files.some(f => f.id === 'tak') && gd.state.files.some(f => f.id === 'kezi'), 'a takarítás és a kézi mentés fájljai megmaradnak');

  // ugyanazon a napon még egyszer: nem készül második fájl
  const count = gd.state.files.length;
  const j2 = await (await cron()).json();
  ok(j2.skipped === true && gd.state.files.length === count, 'egy nap csak egyszer ment');

  // ha a régiek listája nem jön le, a mentés attól még megvan
  await db.collection('settings').updateOne({ _id: 'drive_backup' }, { $unset: { daily: '' } });
  gd.state.mode = 'fail-list';
  const r3 = await cron();
  ok(r3.status === 200 && gd.state.files.length === count + 1, 'a ritkítás hibája nem rontja el a mentést');
  gd.state.mode = 'ok';

  // feltöltési hiba: a futás hibás, a Rendszer oldalon látszik
  await db.collection('settings').updateOne({ _id: 'drive_backup' }, { $unset: { daily: '' } });
  gd.state.mode = 'fail-upload';
  ok((await cron()).status === 500, 'sikertelen feltöltésnél hibával áll le');
  const sys = await (await fetch(`${BASE}/api/admin-system`, { headers: { Cookie: `tavern_session=${tok}` } })).json();
  const job = sys.jobs?.find(j => j.job === 'backup');
  ok(job && job.status === 'error' && /feltöltés nem sikerült/i.test(job.lastRun?.error || ''), `a Rendszer oldalon: Napi mentés, hibával (${job?.status}, ${job?.lastRun?.error})`);
} finally {
  await gd.close(); await client.close(); summary();
}
