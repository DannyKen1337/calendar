// Heti takarítás mentéssel: a törlés előtt minden törlendő adat (régi események a jelentkezőkkel, lejárt előrendelések,
// egy évnél régebbi levelek, üzenetszálak, naplóbejegyzések, inaktív játékosok, lejárt tiltások) egy JSON-fájlba kerül a
// zárt mentési tárhelyen (lib/backupStore.js, „mentesek/”). Ha a mentés nem sikerül, semmi nem törlődik. Az 1 évnél régebbi
// takarítási mentések törlődnek. A Rendszer oldal „Mentés most” gombja a teljes adatbázist menti (jelszavak nélkül).
// Hamis zárt Blob-tárhellyel (tests/e2e/fake-blob.mjs, 25876-os port).
import { openDb, token, browser, page, ok, summary, wait, SHOTS, BASE } from './lib.mjs';
import { startBlob } from './fake-blob.mjs';

const { client, db } = await openDb();
const owner = (await db.collection('users').insertOne({ username: 'MentoTulaj', email: 'mt@x.hu', password: 'titkos-hash-123', role: 'owner', lastSeenChangelog: '9999' })).insertedId;
const tok = await token(owner, 'MentoTulaj', 'owner');
const ago = (months) => { const d = new Date(); d.setMonth(d.getMonth() - months); return d; };
const day = (d) => d.toISOString().slice(0, 10);

const oldEv = (await db.collection('tournaments').insertOne({ name: 'Régi verseny', date: `${day(ago(4))}T18:00`, category: 'Pokémon TCG', store: 'debrecen', max_players: 8, current_players: 1, is_open: false })).insertedId;
const newEv = (await db.collection('tournaments').insertOne({ name: 'Friss verseny', date: `${day(ago(0))}T18:00`, category: 'Pokémon TCG', store: 'debrecen', max_players: 8, current_players: 0, is_open: true })).insertedId;
await db.collection('registrations').insertOne({ tournamentId: String(oldEv), tournamentName: 'Régi verseny', username: 'Regi', name: 'Régi Rudolf', email: 'rudolf@pelda.hu', status: 'Aktív', date: ago(4) });
await db.collection('inbox_mails').insertMany([
  { _id: '<regi@teszt>', from: { address: 'a@pelda.hu' }, subject: 'Régi levél', date: ago(13), text: 'régi' },
  { _id: '<uj@teszt>', from: { address: 'b@pelda.hu' }, subject: 'Új levél', date: ago(1), text: 'új' },
]);
await db.collection('message_threads').insertMany([{ toName: 'Régi szál', lastAt: ago(14), messages: [] }, { toName: 'Új szál', lastAt: ago(2), messages: [] }]);
await db.collection('audit_logs').insertMany([{ adminName: 'x', action: 'RÉGI NAPLÓ', details: 'régi', date: ago(13) }, { adminName: 'x', action: 'ÚJ NAPLÓ', details: 'új', date: ago(1) }]);
const prod = (await db.collection('preorder_products').insertOne({ name: 'Lejárt doboz', category: 'Pokémon TCG', isOpen: false, closedAt: ago(7), perPersonLimit: 0 })).insertedId;
await db.collection('preorders').insertOne({ productId: String(prod), name: 'Elő Ede', email: 'ede@pelda.hu', phone: '+36 30 999 9999', quantity: 1, date: ago(8) });

// játékos-nyilvántartás és feketelista: 1 év (az utolsó részvétel, illetve a letiltás után)
await db.collection('players').insertMany([
  { category: 'Pokémon TCG', name: 'Régi Játékos', email: 'regi.jatekos@pelda.hu', lastSeen: ago(13), createdAt: ago(20) },
  { category: 'Pokémon TCG', name: 'Friss Játékos', lastSeen: ago(1), createdAt: ago(20) },
  { category: 'Pokémon TCG', name: 'Kézi Régi', createdAt: ago(14) },
]);
await db.collection('blacklist').insertMany([
  { email: 'regi.tiltas@pelda.hu', reason: 'teszt', date: ago(13) },
  { email: 'friss.tiltas@pelda.hu', reason: 'teszt', date: ago(1) },
  { email: 'datum.nelkul@pelda.hu', reason: 'régi, dátum nélkül' },
]);

const cron = () => fetch(`${BASE}/api/cron/cleanup`, { headers: { Authorization: 'Bearer e2e-cron-titok' } });
const blob = await startBlob(25876, { host: 'https://mentes.private.blob.vercel-storage.com/' });
const file = (name) => blob.files().find(x => x.name === name);
const b = await browser();
try {
  // 1. a mentés nem sikerül: semmi nem törlődik
  blob.state.mode = 'fail';
  const r1 = await cron();
  ok(r1.status === 500, `sikertelen mentésnél a takarítás hibával áll le (${r1.status})`);
  ok(!!(await db.collection('tournaments').findOne({ _id: oldEv })) && !!(await db.collection('inbox_mails').findOne({ _id: '<regi@teszt>' })) && !!(await db.collection('preorders').findOne({ name: 'Elő Ede' })), 'semmi nem törlődött');
  const run1 = await db.collection('system_runs').findOne({ job: 'cleanup' }, { sort: { at: -1 } });
  ok(run1 && !run1.ok && /mentés nem sikerült/i.test(run1.error || ''), `a hiba a Rendszer oldalra kerül (${run1?.error})`);

  // 2. a mentés sikerül: előbb ment, utána töröl; az 1 évnél régebbi takarítási mentés törlődik, a friss marad
  blob.state.mode = 'ok';
  const oldBackup = `tavern-takaritas-${day(ago(13))}.json`;
  const recentBackup = `tavern-takaritas-${day(ago(2))}.json`;
  blob.add(`mentesek/${oldBackup}`); blob.add(`mentesek/${recentBackup}`);
  const r2 = await cron();
  const j2 = await r2.json();
  ok(!file(oldBackup) && !!file(recentBackup) && j2.prunedBackups === 1, `az 1 évnél régebbi takarítási mentés törlődött, a friss megmaradt (${j2.prunedBackups})`);
  ok(r2.status === 200 && /^tavern-takaritas-\d{4}-\d{2}-\d{2}\.json$/.test(j2.backup?.name || ''), `mentés a zárt tárhelyre (${j2.backup?.name})`);
  const saved = file(j2.backup?.name);
  ok(saved?.pathname === `mentesek/${j2.backup?.name}`, 'a „mentesek/” mappába');
  const c = saved?.json || {};
  ok(c.tournaments?.some(t => t.name === 'Régi verseny') && c.registrations?.some(r => r.email === 'rudolf@pelda.hu') && c.preorders?.some(p => p.name === 'Elő Ede') && c.preorderProducts?.some(p => p.name === 'Lejárt doboz'), 'a mentésben a régi esemény a jelentkezőjével és a lejárt előrendelés');
  ok(c.inboxMails?.length === 1 && c.inboxMails[0].subject === 'Régi levél' && c.messageThreads?.length === 1 && c.auditLogs?.some(l => l.action === 'RÉGI NAPLÓ') && !c.tournaments?.some(t => t.name === 'Friss verseny'), 'csak a 12 hónapnál régebbi levél, szál és napló (és a friss esemény nem)');
  ok(!(await db.collection('tournaments').findOne({ _id: oldEv })) && !(await db.collection('registrations').findOne({ email: 'rudolf@pelda.hu' })) && !(await db.collection('preorders').findOne({ name: 'Elő Ede' })), 'mentés után a régi adatok törlődtek');
  ok(!(await db.collection('inbox_mails').findOne({ _id: '<regi@teszt>' })) && !!(await db.collection('inbox_mails').findOne({ _id: '<uj@teszt>' })) && (await db.collection('message_threads').countDocuments()) === 1 && !(await db.collection('audit_logs').findOne({ action: 'RÉGI NAPLÓ' })) && !!(await db.collection('audit_logs').findOne({ action: 'ÚJ NAPLÓ' })), '12 hónap: a régi levél, szál, napló törlődött, az új megmaradt');
  ok(!!(await db.collection('tournaments').findOne({ _id: newEv })), 'a friss esemény megmaradt');
  const playersLeft = (await db.collection('players').find({}).toArray()).map(p => p.name);
  ok(playersLeft.join() === 'Friss Játékos' && c.players?.length === 2 && c.players.some(p => p.email === 'regi.jatekos@pelda.hu'), `játékos-nyilvántartás: az 1 éve nem látott és a régi kézi tétel törlődött, előtte mentve (marad: ${playersLeft.join(', ')})`);
  const bans = await db.collection('blacklist').find({}).toArray();
  ok(bans.map(x => x.email).sort().join() === 'datum.nelkul@pelda.hu,friss.tiltas@pelda.hu' && c.blacklist?.length === 1 && !!bans.find(x => x.email === 'datum.nelkul@pelda.hu')?.date, `feketelista: az 1 évnél régebbi tiltás törlődött, a dátum nélküli mai dátumot kapott (marad: ${bans.map(x => x.email).join(', ')})`);
  ok(!!(await db.collection('audit_logs').findOne({ action: 'AUTOMATA TAKARÍTÁS', details: /Előtte elmentve: tavern-takaritas-/ })), 'a naplóban: mit törölt, és hova mentette');

  // 3. nincs mit törölni: nincs új mentés
  const before = blob.files().length;
  await cron();
  ok(blob.files().length === before, 'ha nincs mit törölni, nem készül fölösleges mentés');

  // 4. „Mentés most”: teljes adatbázis, jelszavak nélkül
  const r4 = await fetch(`${BASE}/api/admin-backup`, { method: 'POST', headers: { Cookie: `tavern_session=${tok}` } });
  const j4 = await r4.json();
  const full = file(j4.name);
  ok(r4.status === 200 && /^tavern-teljes-mentes-/.test(j4.name) && full?.pathname === `mentesek/${j4.name}`, `teljes mentés a zárt tárhelyre (${j4.name})`);
  ok(full?.json?.users?.some(u => u.username === 'MentoTulaj') && !JSON.stringify(full?.json || {}).includes('titkos-hash-123') && Array.isArray(full?.json?.inboxMails), 'a teljes mentésben minden benne van, a jelszó nem');
  ok((await fetch(`${BASE}/api/admin-backup`, { method: 'POST' })).status === 403, 'belépés nélkül nem lehet menteni');

  // 5. a tárhely hibát ad: érthető hibaüzenet
  blob.state.mode = 'fail';
  const r6 = await fetch(`${BASE}/api/admin-backup`, { method: 'POST', headers: { Cookie: `tavern_session=${tok}` } });
  ok(r6.status === 502 && /mentés nem sikerült/.test((await r6.json()).error || ''), 'tárhelyhibánál érthető hibaüzenet');

  // Rendszer oldal: állapot, utolsó mentés, hiba; „Mentés most” után a hiba eltűnik
  blob.state.mode = 'ok';
  const p = await page(b, tok);
  await p.goto(`${BASE}/admin/rendszer`, { waitUntil: 'networkidle2', timeout: 240000 });
  await p.waitForSelector('[data-drive-mentes]', { timeout: 30000 }).catch(() => {});
  const panelText = await p.$eval('[data-drive-mentes]', el => el.textContent).catch(() => '');
  ok(/mentés nem sikerült/.test(panelText) && /tavern-teljes-mentes-/.test(panelText) && /zárt/.test(panelText) && !(/Google/.test(panelText)), 'a Rendszer oldalon az utolsó mentés és a hiba (zárt tárhely, Google nélkül)');
  ok(/admin-backup\?letolt=mentesek/.test(await p.$eval('[data-mentes-letolt]', a => a.getAttribute('href')).catch(() => '')), 'az utolsó mentés letölthető (a tulajdonosnak)');
  await p.click('[data-drive-most]');
  await p.waitForFunction(() => !/mentés nem sikerült/.test(document.querySelector('[data-drive-mentes]')?.textContent || ''), { timeout: 20000 }).catch(() => {});
  ok(!/mentés nem sikerült/.test(await p.$eval('[data-drive-mentes]', el => el.textContent)), '„Mentés most” gombbal ment, és a hiba eltűnik');
  await p.screenshot({ path: `${SHOTS}takaritas-mentes.jpg`, quality: 60, fullPage: true });
  console.log('  böngészőhibák:', p.errs.join(' | ') || 'nincs');
} finally {
  await b.close(); await blob.close(); await client.close(); summary();
}
