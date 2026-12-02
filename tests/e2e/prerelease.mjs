// Prerelease oldal (2026-12-01, a felhasználó kérése; lib/prerelease.js): www.tavern.hu/prerelease, két nyelven. Az időpontok
// a naptár „Prerelease” eseményei; a szabályt az admin állítja (legfeljebb N időpont, csoportonként egy). Jelentkezés több
// időpontra (betelt: várólista sorszámmal), közös két nyelvű levél lemondó kóddal és leiratkozó linkekkel; lejelentkezés
// e-mail + kóddal; „Elfelejtettem a kódot”; lezárt időpontról nincs leiratkozás. A naptárból nem lehet rá jelentkezni.
// Hamis SMTP (levelezős kör).
import { openDb, token, browser, page, ok, summary, wait, SHOTS, BASE } from './lib.mjs';
import { startSmtp } from './fake-smtp.mjs';

const { client, db } = await openDb();
const pad = (n) => String(n).padStart(2, '0');
const day = (o) => { const d = new Date(); d.setDate(d.getDate() + o); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const owner = (await db.collection('users').insertOne({ username: 'PreTulaj', email: 'pt@pelda.hu', password: 'x', role: 'owner', lastSeenChangelog: '9999' })).insertedId;
const tok = await token(owner, 'PreTulaj', 'owner');
const ins = async (doc) => String((await db.collection('tournaments').insertOne({ category: 'Pokémon TCG', store: 'jatekceh', eventType: 'prerelease', max_players: 2, current_players: 0, queue_count: 0, is_open: true, createdAt: new Date(), ...doc })).insertedId);
const E1 = await ins({ name: 'Prerelease szombat', date: `${day(10)}T10:00`, prereleaseGroup: '1. hétvége' });
const E2 = await ins({ name: 'Prerelease vasárnap', date: `${day(11)}T10:00`, prereleaseGroup: '1. hétvége' });
const E3 = await ins({ name: 'Prerelease Tavern', date: `${day(17)}T10:00`, prereleaseGroup: '2. hétvége', store: 'debrecen', max_players: 1 });
const E4 = await ins({ name: 'Prerelease extra', date: `${day(20)}T16:00` });
const E5 = await ins({ name: 'Prerelease lezárt', date: `${day(18)}T10:00`, prereleaseGroup: '2. hétvége', is_open: false });
const PAST = await ins({ name: 'Régi prerelease', date: `${day(-3)}T10:00` });
await db.collection('tournaments').insertOne({ name: 'Sima verseny', category: 'Pokémon TCG', store: 'debrecen', date: `${day(5)}T17:00`, max_players: 10, current_players: 0, is_open: true });

const api = async (body, ip = '10.7.0.1') => {
  const r = await fetch(`${BASE}/api/prerelease`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': ip }, body: JSON.stringify(body) });
  return { status: r.status, data: await r.json().catch(() => ({})) };
};
const person = (n) => ({ lastName: `Teszt${n}`, firstName: `Elek${n}`, email: `pre${n}@pelda.hu`, city: 'Debrecen' });
const regsOf = (email) => db.collection('registrations').find({ email }).toArray();
const mailTo = async (smtp, email, re, nth = 0) => { for (let i = 0; i < 50; i++) { const l = (await smtp.mails()).filter(x => x.to.includes(email) && re.test(x.subject)); if (l[nth]) return l[nth]; await wait(200); } return null; };

const smtp = await startSmtp();
const b = await browser();
try {
  // --- nyilvános oldal, telefonon ---
  const p = await page(b, null, 402, 874);
  const res = await p.goto(`${BASE}/prerelease`, { waitUntil: 'networkidle2', timeout: 240000 });
  const t = await p.evaluate(() => document.body.innerText);
  ok(res.status() === 200 && /Prerelease/.test(t) && /Nyisd ki elsőként az új szettet! \/ Open the new set first!/.test(t), 'az oldal betölt, két nyelven');
  const slots = await p.$$eval('[data-idopont]', els => els.map(e => e.dataset.idopont));
  ok(slots.length === 5 && !slots.includes(PAST), `csak a közelgő prerelease időpontok (${slots.length}; a régi és a sima verseny nem)`);
  const rules = await p.$eval('[data-szabalyok]', e => e.textContent).catch(() => '');
  const groupTitles = await p.$$eval('[data-prerelease] h3', els => els.map(e => e.textContent));
  ok(/Legfeljebb 2 időpontot választhatsz/.test(rules) && /Csoportonként csak egy időpontot/.test(rules) && groupTitles.includes('1. hétvége') && groupTitles.includes('2. hétvége'), `a szabály kiírva (alapból 2 időpont, csoportonként egy), a csoportok címmel [${rules.slice(0, 120)} | ${groupTitles.join(', ')}]`);
  await p.click(`[data-idopont="${E1}"]`);
  await p.click(`[data-idopont="${E2}"]`);
  let picked = await p.$$eval('[data-idopont] input:checked', els => els.map(e => e.id.replace('idopont-', '')));
  ok(picked.join() === E2, 'ugyanabból a csoportból a második választás lecseréli az elsőt');
  await p.click(`[data-idopont="${E3}"]`);
  ok((await p.$eval('[data-szamlalo]', e => e.textContent)) === '2/2' && await p.$eval(`#idopont-${E4}`, i => i.disabled), 'két választás után a többi nem jelölhető (2/2)');
  ok(await p.$eval(`#idopont-${E5}`, i => i.disabled) && /Lezárva \/ Closed/.test(await p.$eval(`[data-idopont="${E5}"]`, e => e.textContent)), 'a lezárt időpont nem választható');
  const sizes = await p.$$eval('[data-idopont], [data-ful]', els => els.map(e => e.getBoundingClientRect().height));
  ok(sizes.every(h => h >= 44) && await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'minden választó legalább 44 px, nincs vízszintes görgetés');
  const v1 = person(1);
  await p.type('#pre-lastName', v1.lastName); await p.type('#pre-firstName', v1.firstName); await p.type('#pre-email', v1.email); await p.type('#pre-city', v1.city);
  await p.screenshot({ path: `${SHOTS}prerelease.jpg`, quality: 60, fullPage: true });
  await p.click('[data-kuld]');
  await p.waitForSelector('[data-eredmeny]', { timeout: 20000 }).catch(() => {});
  ok(/biztos hely \/ place confirmed/.test(await p.$eval('[data-eredmeny]', e => e.textContent).catch(() => '')), 'jelentkezés a felületen: biztos hely mindkét időpontra');
  const r1 = await regsOf(v1.email);
  ok(r1.length === 2 && r1.every(r => r.city === 'Debrecen' && r.source === 'prerelease' && /^[A-HJ-NP-Z2-9]{8}$/.test(r.prereleaseCode) && r.prereleaseCode === r1[0].prereleaseCode), 'két jelentkezés, közös lemondó kóddal, a várossal');
  const m1 = await mailTo(smtp, v1.email, /Prerelease – jelentkezés/);
  ok(m1 && m1.text.includes(r1[0].prereleaseCode) && (m1.html.match(/\/leiratkozas\?token=/g) || []).length === 2 && /Biztos hely \/ Place confirmed/.test(m1.text), 'egy közös, két nyelvű levél: állapot, lemondó kód, időpontonként leiratkozó link');

  // --- szerver: a szabály ---
  let r = await api({ action: 'register', ...v1, eventIds: [E4] });
  ok(r.status === 400 && /már 2 jelentkezésed/.test(r.data.error), 'a már meglévő jelentkezésekkel együtt legfeljebb 2');
  r = await api({ action: 'register', ...person(2), eventIds: [E1, E2] }, '10.7.0.2');
  ok(r.status === 400 && /csoportból csak egy/.test(r.data.error) && /only one date/.test(r.data.error), 'egy csoportból kettő: elutasítva, két nyelven');
  r = await api({ action: 'register', ...person(2), eventIds: [E1, E3, E4] }, '10.7.0.2');
  ok(r.status === 400 && /Legfeljebb 2/.test(r.data.error), 'háromra nem lehet');
  ok((await api({ action: 'register', ...person(2), eventIds: [E5] }, '10.7.0.2')).status === 409 && (await api({ action: 'register', ...person(2), eventIds: [PAST] }, '10.7.0.2')).status === 409, 'lezárt és elmúlt időpontra nem lehet');
  ok((await api({ action: 'register', ...person(2), city: '', eventIds: [E4] }, '10.7.0.2')).data.field === 'city', 'a város kötelező');
  // várólista: E3-ban 1 hely van, az első vevő már elfoglalta
  r = await api({ action: 'register', ...person(2), eventIds: [E3] }, '10.7.0.2');
  ok(r.status === 200 && r.data.results[0].isQueue && r.data.results[0].queuePosition === 1, 'betelt időpont: várólista, 1. hely');
  const m2 = await mailTo(smtp, 'pre2@pelda.hu', /Prerelease – jelentkezés/);
  ok(/Várólista \/ Waitlist – 1\. a sorban \/ #1 in line/.test(m2?.text || ''), 'a levélben a várólista helye');
  await p.goto(`${BASE}/prerelease`, { waitUntil: 'networkidle2' });
  ok((await p.$$eval(`[data-lista="${E3}"] [data-varolista-sorszam]`, els => els.map(e => e.textContent))).join() === 'Teszt2 E.', 'a „Ki jön?” listában a várólista sorszámmal, rövidített névvel');

  // a naptárból nem lehet rá jelentkezni
  const join = await fetch(`${BASE}/api/actions`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ actionType: 'JOIN_TOURNAMENT', payload: { tournamentId: E1, username: 'x1', name: 'X Y', email: 'x@pelda.hu' } }) }).then(x => x.json());
  ok(join.code === 'PRERELEASE', 'a naptár jelentkezése prerelease-re elutasít');
  const jp = await fetch(`${BASE}/jelentkezes/${E1}`, { redirect: 'manual' });
  ok([307, 308].includes(jp.status) && /\/prerelease$/.test(jp.headers.get('location') || ''), 'a /jelentkezes/<id> a prerelease oldalra visz');

  // --- lejelentkezés kóddal ---
  ok((await api({ action: 'unregister', email: v1.email, code: 'ROSSZKOD', eventIds: [E3] })).status === 403, 'hibás kóddal nem');
  r = await api({ action: 'unregister', email: v1.email, code: r1[0].prereleaseCode.toLowerCase(), eventIds: [E3] });
  ok(r.status === 200 && r.data.results[0].removed && (await regsOf(v1.email)).length === 1, 'helyes kóddal (kisbetűvel is) leiratkozott');
  await wait(500);
  ok(['Aktív', 'Active'].includes((await db.collection('registrations').findOne({ email: 'pre2@pelda.hu', tournamentId: E3 }))?.status) && !!(await mailTo(smtp, 'pre2@pelda.hu', /Felkerültél/)), 'a várólistás előlépett, és levelet kapott');
  // felületen is
  await p.click('[data-ful="unregister"]');
  await p.type('#pre-email', v1.email); await p.type('#pre-code', r1[0].prereleaseCode);
  await p.click(`[data-idopont="${E2}"]`);
  await p.click('[data-kuld]');
  await p.waitForSelector('[data-eredmeny]', { timeout: 20000 }).catch(() => {});
  ok(/leiratkozva \/ unregistered/.test(await p.$eval('[data-eredmeny]', e => e.textContent).catch(() => '')) && (await regsOf(v1.email)).length === 0, 'a lejelentkezés fülön is működik');

  // lezárt időpontról nincs leiratkozás (kóddal és a levél linkjével sem)
  const v3 = person(3);
  ok((await api({ action: 'register', ...v3, eventIds: [E4] }, '10.7.0.3')).status === 200, 'a harmadik jelentkezik');
  await db.collection('tournaments').updateOne({ name: 'Prerelease extra' }, { $set: { is_open: false } });
  const reg3 = (await regsOf(v3.email))[0];
  r = await api({ action: 'unregister', email: v3.email, code: reg3.prereleaseCode, eventIds: [E4] }, '10.7.0.3');
  const byLink = await fetch(`${BASE}/api/actions`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ actionType: 'UNSUBSCRIBE_BY_TOKEN', payload: { token: reg3.cancelToken } }) });
  ok(/Lezárt időpontról/.test(r.data.results?.[0]?.error || '') && byLink.status === 409 && (await regsOf(v3.email)).length === 1, 'lezárt időpontról sem kóddal, sem linkkel nem lehet leiratkozni');

  // elfelejtett kód: mindig ugyanaz a válasz; akinek van jelentkezése, levelet kap; 2 percen belül nem újra
  const rc = await api({ action: 'resend_code', email: v3.email }, '10.7.0.3');
  const rcNone = await api({ action: 'resend_code', email: 'senki@pelda.hu' }, '10.7.0.3');
  ok(rc.status === 200 && rc.data.message === rcNone.data.message, 'az elfelejtett kód válasza mindenkinek ugyanaz');
  ok(!!(await mailTo(smtp, v3.email, /Lemondó kód/)) && (await api({ action: 'resend_code', email: v3.email }, '10.7.0.3')).status === 429, 'a kód levélben megjön, 2 percen belül nem kérhető újra');

  // --- admin: a szabály kézzel állítható ---
  const ad = await page(b, tok, 1280, 900);
  await ad.goto(`${BASE}/admin/prerelease`, { waitUntil: 'networkidle2', timeout: 240000 });
  await ad.waitForSelector('[data-pre-mentes]', { timeout: 30000 }).catch(() => {});
  ok((await ad.$$('[data-pre-esemeny]')).length === 5, 'az adminban a közelgő prerelease időpontok');
  const maxSel = (await ad.$('input[data-pre-max]')) ? 'input[data-pre-max]' : '[data-pre-max] input';
  await ad.click(maxSel, { clickCount: 3 }); await ad.type(maxSel, '3');
  await ad.click('[data-pre-csoport]');
  await ad.click('[data-pre-mentes]');
  await wait(800);
  const st = await db.collection('settings').findOne({ _id: 'prerelease' });
  ok(st?.maxChoices === 3 && st?.onePerGroup === false, 'a szabály mentve (3 időpont, csoport nélkül)');
  ok(!!(await db.collection('audit_logs').findOne({ action: 'PRERELEASE BEÁLLÍTÁS' })), 'naplózva');
  await ad.screenshot({ path: `${SHOTS}prerelease-admin.jpg`, quality: 60 });
  r = await api({ action: 'register', ...person(4), eventIds: [E1, E2, E3] }, '10.7.0.4');
  ok(r.status === 200 && r.data.results.length === 3, 'az új szabállyal egy csoportból kettő és összesen három is mehet');
  await p.goto(`${BASE}/prerelease`, { waitUntil: 'networkidle2' });
  ok(/Legfeljebb 3 időpontot/.test(await p.evaluate(() => document.body.innerText)), 'az oldalon is az új szabály látszik');
  // az eseménynél a csoport menthető
  const add = await fetch(`${BASE}/api/actions`, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: `tavern_session=${tok}` }, body: JSON.stringify({ actionType: 'ADD_TOURNAMENT', payload: { name: 'Új prerelease', category: 'Pokémon TCG', store: 'debrecen', date: `${day(30)}T10:00`, max_players: 20, eventType: 'prerelease', prereleaseGroup: '3. hétvége' } }) });
  ok(add.status === 200 && (await db.collection('tournaments').findOne({ name: 'Új prerelease' }))?.prereleaseGroup === '3. hétvége', 'új prerelease esemény csoporttal menthető');
  console.log('  böngészőhibák:', [...p.errs, ...ad.errs].join(' | ') || 'nincs');
} finally {
  await b.close(); await smtp.close(); await client.close(); summary();
}
