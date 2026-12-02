// Pokémon prerelease (2026-12-02, a felhasználó kérése; lib/prerelease.js): www.tavern.hu/pokemon/prerelease-debrecen és
// …-miskolc, két nyelven. Az időpontok a naptár „Prerelease” típusú Pokémon eseményei, a város a boltból; szerkeszteni csak a
// „Pokémon prerelease” joggal lehet; a szabályt az admin állítja (legfeljebb N időpont, csoportonként egy). Jelentkezés több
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
const M1 = await ins({ name: 'Prerelease Miskolc', date: `${day(12)}T10:00`, store: 'miskolc' });
const PAST = await ins({ name: 'Régi prerelease', date: `${day(-3)}T10:00` });
await db.collection('tournaments').insertOne({ name: 'Sima verseny', category: 'Pokémon TCG', store: 'debrecen', date: `${day(5)}T17:00`, max_players: 10, current_players: 0, is_open: true });

const api = async (body, ip = '10.7.0.1') => {
  const r = await fetch(`${BASE}/api/prerelease`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': ip }, body: JSON.stringify({ place: 'debrecen', ...body }) });
  return { status: r.status, data: await r.json().catch(() => ({})) };
};
const person = (n) => ({ lastName: `Teszt${n}`, firstName: `Elek${n}`, email: `pre${n}@pelda.hu`, city: 'Debrecen' });
const regsOf = (email) => db.collection('registrations').find({ email }).toArray();
// a levélben lévő megerősítő gomb
const confirmReg = async (email) => api({ action: 'confirm', token: (await db.collection('registrations').findOne({ email, pending: true }))?.confirmToken });
const mailTo = async (smtp, email, re, nth = 0) => { for (let i = 0; i < 50; i++) { const l = (await smtp.mails()).filter(x => x.to.includes(email) && re.test(x.subject)); if (l[nth]) return l[nth]; await wait(200); } return null; };

const smtp = await startSmtp();
const b = await browser();
try {
  // --- nyilvános oldal, telefonon ---
  const p = await page(b, null, 402, 874);
  const res = await p.goto(`${BASE}/pokemon/prerelease-debrecen`, { waitUntil: 'networkidle2', timeout: 240000 });
  const t = await p.evaluate(() => document.body.innerText);
  ok(res.status() === 200 && /Prerelease/.test(t) && /Nyisd ki elsőként az új szettet!\s+Open the new set first!/.test(t), 'az oldal betölt, két nyelven');
  const slots = await p.$$eval('[data-idopont]', els => els.map(e => e.dataset.idopont));
  ok(slots.length === 5 && !slots.includes(PAST), `csak a közelgő prerelease időpontok (${slots.length}; a régi, a miskolci és a sima verseny nem)`);
  ok(!slots.includes(M1), 'a miskolci időpont nincs a debreceni oldalon');
  const groupTitles = await p.$$eval('[data-csoport]', els => els.map(e => e.dataset.csoport));
  ok((await p.$eval('[data-szamlalo]', e => e.textContent)) === '0/2' && groupTitles.join() === '1. hétvége,2. hétvége,' && (await p.$$('[data-egyet]')).length === 2, `a szabály látszik: két üres hely, csoportonként „egyet választhatsz” (${groupTitles.join(' | ')})`);
  ok((await p.$$eval(`[data-idopont="${E1}"] [data-helyek] i`, els => els.length)) === 2, 'a férőhely kis kártyákkal (egy kártya egy hely)');
  await p.click(`[data-idopont="${E1}"]`);
  await p.click(`[data-idopont="${E2}"]`);
  let picked = await p.$$eval('[data-idopont] input:checked', els => els.map(e => e.id.replace('idopont-', '')));
  ok(picked.join() === E2, 'ugyanabból a csoportból a második választás lecseréli az elsőt');
  await p.click(`[data-idopont="${E3}"]`);
  ok((await p.$eval('[data-szamlalo]', e => e.textContent)) === '2/2' && await p.$eval(`#idopont-${E4}`, i => i.disabled), 'két választás után a többi nem jelölhető (2/2)');
  ok((await p.$$eval('[data-valasztott]', els => els.map(e => e.dataset.valasztott))).join() === [E2, E3].join(), 'a választott dátumok kitöltik a helyeket');
  ok(await p.$eval(`#idopont-${E5}`, i => i.disabled) && /A jelentkezés lezárult/.test(await p.$eval(`[data-idopont="${E5}"]`, e => e.textContent)), 'a lezárt időpont nem választható');
  const sizes = await p.$$eval('[data-idopont], [data-ful], [data-kuld], [data-valasztott], form summary, nav a', els => els.map(e => e.getBoundingClientRect().height));
  ok(sizes.every(h => h >= 44) && await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `minden választó legalább 44 px, nincs vízszintes görgetés (legkisebb: ${Math.min(...sizes)})`);
  const v1 = person(1);
  const wide = await page(b, null, 1440, 900);
  await wide.goto(`${BASE}/pokemon/prerelease-debrecen`, { waitUntil: 'networkidle2' });
  await wide.click(`[data-idopont="${E2}"]`);
  await wait(500);
  ok(await wide.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'gépen nincs vízszintes görgetés');
  await wide.screenshot({ path: `${SHOTS}prerelease-gep.jpg`, quality: 70, fullPage: true });
  await wide.close();
  await p.bringToFront();
  await p.type('#pre-lastName', v1.lastName); await p.type('#pre-firstName', v1.firstName); await p.type('#pre-email', v1.email); await p.type('#pre-city', v1.city);
  await p.screenshot({ path: `${SHOTS}prerelease.jpg`, quality: 60, fullPage: true });
  await p.click('[data-kuld]');
  await p.waitForSelector('[data-eredmeny]', { timeout: 20000 }).catch(() => {});
  const waitTxt = await p.evaluate(() => document.querySelector('[data-prerelease]').innerText);
  ok(!!(await p.$('[data-megerosites-kell]')) && /15 percen belül/.test(waitTxt) && waitTxt.includes(v1.email) && !/Biztos helyed van/.test(waitTxt), 'jelentkezés után: még nem biztos, e-mailben kell megerősíteni 15 percen belül');
  await p.screenshot({ path: `${SHOTS}prerelease-megerosites.jpg`, quality: 70 });
  const pend = await regsOf(v1.email);
  const mins = (pend[0].confirmBy - Date.now()) / 60000;
  ok(pend.length === 2 && pend.every(x => x.pending === true && x.confirmToken === pend[0].confirmToken) && mins > 14 && mins <= 15 && (await db.collection('tournaments').findOne({ name: 'Prerelease Tavern' })).current_players === 1, 'a hely addig foglalt (15 perc), egy gomb erősíti meg mindkét időpontot');
  const pubNames = JSON.stringify(await (await fetch(`${BASE}/api/prerelease?place=debrecen`)).json()) + await (await fetch(`${BASE}/api/public-data`)).text();
  ok(!pubNames.includes('Teszt1') && !pubNames.includes(pend[0].confirmToken), 'megerősítés előtt a neve sehol nem látszik');
  const cm = await mailTo(smtp, v1.email, /Erősítsd meg/);
  const link = (cm?.html.match(/href="([^"]*\/pokemon\/megerosites[^"]*)"/) || [])[1]?.replace(/&amp;/g, '&');
  ok(!!link && /Megerősítem \/ Confirm/.test(cm.html) && !cm.text.includes(pend[0].prereleaseCode), 'a levélben a megerősítő gomb (a lemondó kód még nincs benne)');
  await (await fetch(link)).text();
  ok((await regsOf(v1.email)).every(x => x.pending), 'a levelező előzetes megnyitása nem erősíti meg');
  const againReg = await api({ action: 'register', ...v1, eventIds: [E2] });
  ok(againReg.status === 409 && againReg.data.code === 'PENDING' && !!(await mailTo(smtp, v1.email, /Erősítsd meg/, 1)) && (await regsOf(v1.email)).length === 2, 'ha újra próbálja, a megerősítő levél megy ki újra, nem lesz dupla jelentkezés');
  const cp = await page(b, null, 402, 874);
  await cp.goto(link, { waitUntil: 'networkidle2', timeout: 240000 });
  await cp.waitForSelector('[data-megerosites="done"]', { timeout: 20000 }).catch(() => {});
  ok(/Megerősítetted a jelentkezésed/.test(await cp.evaluate(() => document.body.innerText)) && /Biztos helyed van/.test(await cp.evaluate(() => document.body.innerText)) && (await regsOf(v1.email)).every(x => !x.pending && x.confirmedAt), 'a gomb megnyomása után mindkét helye biztos');
  await cp.screenshot({ path: `${SHOTS}prerelease-megerositve.jpg`, quality: 70 });
  const mailsBefore = (await smtp.mails()).length;
  await cp.reload({ waitUntil: 'networkidle2' });
  await cp.waitForSelector('[data-megerosites="done"]', { timeout: 20000 }).catch(() => {});
  ok(!!(await cp.$('[data-megerosites="done"]')) && (await smtp.mails()).length === mailsBefore, 'másodszor megnyitva is jót ír, újabb levél nélkül');
  await cp.goto(`${BASE}/pokemon/megerosites?token=nincs-ilyen-token-nincs-ilyen&hely=debrecen`, { waitUntil: 'networkidle2' });
  await cp.waitForSelector('[data-megerosites="gone"]', { timeout: 20000 }).catch(() => {});
  ok(/már nem érvényes/.test(await cp.evaluate(() => document.body.innerText)), 'lejárt vagy hibás link: elmagyarázza, hogy jelentkezzen újra');
  await cp.close();
  await p.bringToFront();
  const r1 = await regsOf(v1.email);
  ok(r1.length === 2 && r1.every(r => r.city === 'Debrecen' && r.source === 'prerelease' && /^[A-HJ-NP-Z2-9]{8}$/.test(r.prereleaseCode) && r.prereleaseCode === r1[0].prereleaseCode), 'két jelentkezés, közös lemondó kóddal, a várossal');
  const m1 = await mailTo(smtp, v1.email, /Prerelease Debrecen – jelentkezés/);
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
  const c2 = await confirmReg('pre2@pelda.hu');
  ok(c2.data.results?.[0]?.isQueue && c2.data.results[0].queuePosition === 1, 'a várólistás is rögtön megerősít, és a sorban marad');
  const m2 = await mailTo(smtp, 'pre2@pelda.hu', /Prerelease Debrecen – jelentkezés/);
  ok(/Várólista \/ Waitlist – 1\. a sorban \/ #1 in line/.test(m2?.text || ''), 'a levélben a várólista helye');
  await p.goto(`${BASE}/pokemon/prerelease-debrecen`, { waitUntil: 'networkidle2' });
  ok((await p.$$eval(`[data-lista="${E3}"] [data-varolista-sorszam]`, els => els.map(e => e.textContent))).join() === 'Teszt2 E.', 'a „Ki jön?” listában a várólista sorszámmal, rövidített névvel');

  // a naptárból nem lehet rá jelentkezni
  const join = await fetch(`${BASE}/api/actions`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ actionType: 'JOIN_TOURNAMENT', payload: { tournamentId: E1, username: 'x1', name: 'X Y', email: 'x@pelda.hu' } }) }).then(x => x.json());
  ok(join.code === 'PRERELEASE', 'a naptár jelentkezése prerelease-re elutasít');
  const jp = await fetch(`${BASE}/jelentkezes/${E1}`, { redirect: 'manual' });
  ok([307, 308].includes(jp.status) && new RegExp(`/esemeny/${E1}$`).test(jp.headers.get('location') || '') && !JSON.stringify(join).includes('/pokemon/'), 'a /jelentkezes/<id> az esemény oldalára visz, a jelentkező oldal címe nem derül ki');

  // a miskolci oldal: csak a miskolci időpont; a debreceni oldalról miskolcira nem lehet jelentkezni
  const mp = await page(b, null, 402, 874);
  await mp.goto(`${BASE}/pokemon/prerelease-miskolc`, { waitUntil: 'networkidle2' });
  ok((await mp.$$eval('[data-idopont]', els => els.map(e => e.dataset.idopont))).join() === M1 && /Pokémon prerelease Miskolc/.test(await mp.$eval('h1', e => e.textContent)), 'a miskolci oldalon csak a miskolci időpont');
  ok((await api({ action: 'register', ...person(9), eventIds: [M1] }, '10.7.0.9')).status === 409 && (await api({ place: 'miskolc', action: 'register', ...person(9), eventIds: [M1] }, '10.7.0.9')).status === 200, 'miskolci időpontra csak a miskolci oldalról lehet jelentkezni');
  ok((await api({ place: 'budapest', action: 'register', ...person(9), eventIds: [M1] }, '10.7.0.9')).status === 400 && (await fetch(`${BASE}/pokemon/prerelease-budapest`)).status === 404 && (await fetch(`${BASE}/prerelease`)).status === 404, 'ismeretlen város: nincs ilyen oldal');
  // a naptárban és a keresőkben sehol nincs hivatkozás a jelentkező oldalra (a linket a szervezők osztják meg a közösséggel)
  for (const [id, city] of [[E1, 'debrecen'], [M1, 'miskolc'], [E5, 'debrecen']]) {
    await mp.goto(`${BASE}/esemeny/${id}`, { waitUntil: 'networkidle2' });
    const btns = await mp.$$eval('button', els => els.map(e => e.textContent.trim()));
    ok(!!(await mp.$('[data-prerelease-megjegyzes]')) && !btns.some(x => /^(Jelentkez|Leiratkoz|Prerelease)/.test(x)) && !(await mp.content()).includes('/pokemon/prerelease'), `esemény oldal (${city}): nincs jelentkezés és link, csak egy mondat`);
  }
  const noLink = await Promise.all(['/naptar', '/api/public-data', '/sitemap.xml', '/robots.txt'].map(async u => (await (await fetch(BASE + u)).text()).includes('/pokemon/')));
  const preHtml = await (await fetch(`${BASE}/pokemon/prerelease-debrecen`)).text();
  ok(noLink.every(x => !x) && /<meta name="robots" content="noindex, nofollow"/.test(preHtml) && !preHtml.includes('prerelease-miskolc'), 'a naptárban, az oldaltérképben és a másik város oldalán sincs link, a keresők nem veszik fel');

  // --- a külön jog ---
  const mk = async (username, features, allowedCategories = ['Pokémon TCG'], allowedStores = ['debrecen', 'jatekceh']) => token((await db.collection('users').insertOne({ username, email: `${username}@pelda.hu`, password: 'x', role: 'admin', features, allowedCategories, allowedStores, lastSeenChangelog: '9999' })).insertedId, username, 'admin');
  const without = await mk('JogNelkul', []), withRight = await mk('JoggalVan', ['prerelease']);
  const act = (t, actionType, payload) => fetch(`${BASE}/api/actions`, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: `tavern_session=${t}` }, body: JSON.stringify({ actionType, payload }) }).then(x => x.status);
  const adm = (t, body) => fetch(`${BASE}/api/admin-prerelease`, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', Cookie: `tavern_session=${t}` }, ...(body && { body: JSON.stringify(body) }) });
  const plain = String((await db.collection('tournaments').findOne({ name: 'Sima verseny' }))._id);
  const denied = [
    await act(without, 'EDIT_TOURNAMENT', { id: E1, name: 'Átírva' }), await act(without, 'TOGGLE_GATE', { tournamentId: E1, newState: false }), await act(without, 'DELETE_TOURNAMENT', { id: E1 }),
    await act(without, 'EDIT_TOURNAMENT', { id: plain, eventType: 'prerelease' }), await act(without, 'ADD_TOURNAMENT', { name: 'Tiltott', category: 'Pokémon TCG', store: 'debrecen', date: `${day(31)}T10:00`, max_players: 5, eventType: 'prerelease' }),
    (await adm(without)).status, (await adm(without, { city: 'debrecen', maxChoices: 9, onePerGroup: false })).status,
  ];
  ok(denied.every(x => x === 403) && (await db.collection('tournaments').findOne({ name: 'Prerelease szombat' }))?.is_open === true, `jog nélkül a Pokémon szervező sem szerkesztheti, zárhatja, törölheti, hozhatja létre (${denied.join(', ')})`);
  ok(await act(without, 'EDIT_TOURNAMENT', { id: plain, description: 'mehet' }) === 200, 'a sima Pokémon versenyt jog nélkül is szerkesztheti');
  ok(await act(withRight, 'EDIT_TOURNAMENT', { id: E1, description: 'Hozd a kedved!' }) === 200 && (await adm(withRight)).status === 200, 'a joggal szerkesztheti');
  ok((await (await adm(withRight)).json()).cities.map(c => c.id).join() === 'debrecen' && (await adm(withRight, { city: 'miskolc', maxChoices: 5, onePerGroup: true })).status === 403, 'csak a saját boltja városát látja és állíthatja');
  // a bolt joga dönti el, melyik városét; a prerelease jog mellé a Pokémon játék joga is kell
  const misk = await mk('MiskolciPre', ['prerelease'], ['Pokémon TCG'], ['miskolc']);
  ok((await (await adm(misk)).json()).cities.map(c => c.id).join() === 'miskolc' && await act(misk, 'EDIT_TOURNAMENT', { id: M1, description: 'Miskolc' }) === 200 && await act(misk, 'EDIT_TOURNAMENT', { id: E1, description: 'x' }) === 403, 'miskolci bolttal csak a miskolci prerelease az övé');
  const noGame = await mk('JatekNelkul', ['prerelease'], ['Riftbound'], ['debrecen', 'jatekceh', 'miskolc']);
  ok((await adm(noGame)).status === 403 && await act(noGame, 'EDIT_TOURNAMENT', { id: E1, description: 'x' }) === 403, 'Pokémon játékjog nélkül a prerelease jog önmagában nem elég');
  // egyetlen csoport jön létre akkor is, ha a Felhasználók oldal több kérést küld egyszerre
  await db.collection('settings').updateOne({ _id: 'default_groups_v1' }, { $set: { at: new Date() } }, { upsert: true });
  await Promise.all([1, 2, 3, 4, 5, 6].map(() => fetch(`${BASE}/api/admin-users`, { headers: { Cookie: `tavern_session=${tok}` } })));
  const preGroups = await db.collection('user_groups').countDocuments({ features: 'prerelease' });
  ok(preGroups === 1, `egy „Pokémon prerelease” csoport van (${preGroups})`);
  const seen = await (await fetch(`${BASE}/api/admin-data`, { headers: { Cookie: `tavern_session=${without}` } })).json();
  ok(Array.isArray(seen.registrations) && !seen.registrations.some(x => String(x.tournamentId) === E3), 'jog nélkül a prerelease jelentkezőit sem látja');

  // --- lejelentkezés kóddal ---
  ok((await api({ action: 'unregister', email: v1.email, code: 'ROSSZKOD', eventIds: [E3] })).status === 403, 'hibás kóddal nem');
  r = await api({ action: 'unregister', email: v1.email, code: r1[0].prereleaseCode.toLowerCase(), eventIds: [E3] });
  ok(r.status === 200 && r.data.results[0].removed && (await regsOf(v1.email)).length === 1, 'helyes kóddal (kisbetűvel is) leiratkozott');
  await wait(500);
  ok(['Aktív', 'Active'].includes((await db.collection('registrations').findOne({ email: 'pre2@pelda.hu', tournamentId: E3 }))?.status) && !!(await mailTo(smtp, 'pre2@pelda.hu', /Bejutottál/)) && /nincs más teendőd/.test((await mailTo(smtp, 'pre2@pelda.hu', /Bejutottál/)).text), 'a várólistás előlépett, és levelet kapott');
  // felületen is
  await mp.close();
  await p.bringToFront();
  await p.click('[data-ful="unregister"]');
  await p.type('#pre-email', v1.email); await p.type('#pre-code', r1[0].prereleaseCode);
  await p.click(`[data-idopont="${E2}"]`);
  await p.click('[data-kuld]');
  await p.waitForSelector('[data-eredmeny]', { timeout: 20000 }).catch(() => {});
  ok(/Leiratkozva/.test(await p.$eval('[data-eredmeny]', e => e.textContent).catch(() => '')) && (await regsOf(v1.email)).length === 0, 'a lejelentkezés fülön is működik');

  // lejárt megerősítés: teljesen törlődik, a hely a sor első megerősített emberéé
  await db.collection('tournaments').updateOne({ name: 'Prerelease Miskolc' }, { $set: { max_players: 1, current_players: 0, queue_count: 0 } });
  await db.collection('registrations').deleteMany({ tournamentId: M1 });
  const mreg = (n) => api({ place: 'miskolc', action: 'register', ...person(n), eventIds: [M1] }, `10.7.1.${n}`);
  await mreg(40); await mreg(41); await mreg(42);
  await confirmReg('pre42@pelda.hu');
  await db.collection('registrations').updateOne({ email: 'pre40@pelda.hu' }, { $set: { confirmBy: new Date(Date.now() - 1000) } });
  await fetch(`${BASE}/api/prerelease?place=miskolc`);
  for (let i = 0; i < 40 && (await regsOf('pre40@pelda.hu')).length; i++) await wait(200);
  await wait(800);
  const m1e = await db.collection('tournaments').findOne({ name: 'Prerelease Miskolc' });
  ok(!(await regsOf('pre40@pelda.hu')).length && (await regsOf('pre42@pelda.hu'))[0].status === 'Aktív' && (await regsOf('pre41@pelda.hu'))[0].status === 'Várólista' && m1e.current_players === 1 && m1e.queue_count === 1, 'lejártakor törlődik, és a sor első megerősített embere jut be (a meg nem erősített nem)');
  ok(!!(await mailTo(smtp, 'pre42@pelda.hu', /Bejutottál/)), 'levelet kap, hogy bejutott a várólistáról');

  // a 15 perc után megnyomott gomb akkor sem erősít meg, ha a takarítás még nem futott le
  await mreg(43);
  const late = (await regsOf('pre43@pelda.hu'))[0];
  await db.collection('registrations').updateOne({ _id: late._id }, { $set: { confirmBy: new Date(Date.now() - 1000) } });
  r = await api({ action: 'confirm', token: late.confirmToken }, '10.7.1.43');
  ok(r.status === 404 && !(await regsOf('pre43@pelda.hu')).length, '15 perc után a levél gombja már nem erősít meg, a jelentkezés törlődik');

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
  const warns = [];
  ad.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) warns.push(m.text().slice(0, 300)); });
  await ad.goto(`${BASE}/admin/prerelease`, { waitUntil: 'networkidle2', timeout: 240000 });
  await ad.waitForSelector('[data-pre-valaszto]', { timeout: 30000 }).catch(() => {});
  const choices = await ad.$$eval('[data-pre-valaszt]', els => els.map(e => e.dataset.preValaszt));
  ok(choices.join() === 'debrecen,miskolc' && !(await ad.$('[data-pre-mentes]')), 'akinek mindkét boltja megvan: előbb választó képernyő');
  await ad.screenshot({ path: `${SHOTS}prerelease-valaszto.jpg`, quality: 60 });
  await ad.click('[data-pre-valaszt="miskolc"]');
  await ad.waitForSelector('[data-pre-varos="miskolc"]', { timeout: 15000 }).catch(() => {});
  ok((await ad.$$('[data-pre-varos="miskolc"] [data-pre-esemeny]')).length === 1 && !(await ad.$('[data-pre-varos="debrecen"]')), 'Miskolcot választva csak a miskolci időpontok');
  // a nem mentett szabály városváltáskor is megmarad; a váltó animációval vált (balra Debrecen)
  await ad.click('[data-pre-valt="debrecen"]');
  await ad.waitForSelector('[data-pre-varos="debrecen"]', { timeout: 15000 }).catch(() => {});
  const anim = await ad.$eval('[data-pre-varos="debrecen"]', e => { const c = getComputedStyle(e.parentElement); return { name: c.animationName, dir: c.getPropertyValue('--dir').trim() }; });
  ok(/slide/.test(anim.name) && anim.dir === '-1' && /varos=debrecen/.test(ad.url()) && await ad.$eval('[data-pre-valt="debrecen"]', e => e.getAttribute('aria-pressed') === 'true'), `fent a váltó: animációval Debrecenre vált (${anim.name}, ${anim.dir})`);
  ok((await ad.$$('[data-pre-varos="debrecen"] [data-pre-esemeny]')).length === 5, 'Debrecenben a debreceni időpontok');
  ok(/jelentkező 5 időpontra/.test(await ad.$eval('[data-pre-osszegzes]', e => e.textContent)), 'fent összegzés: hány jelentkező hány időpontra');
  const maxSel = (await ad.$('input[data-pre-max]')) ? '[data-pre-varos="debrecen"] input[data-pre-max]' : '[data-pre-varos="debrecen"] [data-pre-max] input';
  await ad.click(maxSel, { clickCount: 3 }); await ad.type(maxSel, '3');
  await ad.click('[data-pre-varos="debrecen"] [data-pre-csoport]');
  await ad.click('[data-pre-varos="debrecen"] [data-pre-mentes]');
  await wait(800);
  const st = await db.collection('settings').findOne({ _id: 'prerelease' });
  ok(st?.cities?.debrecen?.maxChoices === 3 && st.cities.debrecen.onePerGroup === false && !st.cities.miskolc && st.cities.debrecen.open === undefined, 'a debreceni szabály mentve (3 időpont, csoport nélkül), a miskolci nem változott');
  ok(!!(await db.collection('audit_logs').findOne({ action: 'PRERELEASE BEÁLLÍTÁS' })), 'naplózva');
  await ad.screenshot({ path: `${SHOTS}prerelease-admin.jpg`, quality: 60 });
  r = await api({ action: 'register', ...person(4), eventIds: [E1, E2, E3] }, '10.7.0.4');
  ok(r.status === 200 && r.data.results.length === 3, 'az új szabállyal egy csoportból kettő és összesen három is mehet');
  await p.goto(`${BASE}/pokemon/prerelease-debrecen`, { waitUntil: 'networkidle2' });
  ok((await p.$eval('[data-szamlalo]', e => e.textContent)) === '0/3' && !(await p.$('[data-egyet]')), 'az oldalon is az új szabály látszik');
  // munka az oldalon: lezárás, jelentkezők, új időpont előre kitöltve
  await ad.bringToFront();
  await ad.click(`[data-pre-esemeny="${E1}"] [data-pre-zar]`);
  await ad.waitForFunction((id) => /Megnyitás/.test(document.querySelector(`[data-pre-esemeny="${id}"] [data-pre-zar]`)?.textContent || ''), { timeout: 15000 }, E1).catch(() => {});
  await wait(500);
  ok((await db.collection('tournaments').findOne({ name: 'Prerelease szombat' }))?.is_open === false, 'egy kattintással lezárható');
  await ad.click(`[data-pre-esemeny="${E3}"] [data-pre-jelentkezok]`);
  await ad.waitForFunction(() => /Teszt/.test(document.querySelector('.ant-modal')?.textContent || ''), { timeout: 15000 }).catch(() => {});
  ok(/Teszt/.test(await ad.$eval('.ant-modal', e => e.textContent).catch(() => '')), 'a jelentkezők ablaka itt is megnyílik');
  await ad.keyboard.press('Escape');
  await wait(600);
  await ad.reload({ waitUntil: 'networkidle2' });
  await ad.waitForSelector('[data-pre-uj]', { timeout: 30000 });
  await ad.click('[data-pre-uj]');
  await ad.waitForSelector('[data-uj-idopontok]', { timeout: 15000 }).catch(() => {});
  await wait(500);
  const row = (id) => `[data-uj-sor="${id}"]`;
  const setDate = (id, value) => ad.$eval(`${row(id)} [data-uj-datum]`, (i, v) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, v); i.dispatchEvent(new Event('input', { bubbles: true })); }, value);
  const dates = () => ad.$$eval('[data-uj-datum]', els => els.map(e => e.value));
  const groupNames = () => ad.$$eval('[data-uj-csoportnev]', els => els.map(e => e.value));
  ok((await ad.$eval('[data-uj-nev]', i => i.value)) === 'Pokémon Prerelease' && (await groupNames()).join() === '3. hétvége' && (await dates()).length === 1, `az „Új időpontok” ablaka előre kitöltve, a következő szabad csoportnévvel (${(await groupNames()).join()})`);
  await ad.click('[data-uj-letrehoz]');
  await wait(300);
  ok(/Add meg a dátumot/.test(await ad.$eval('[data-uj-idopontok]', e => e.textContent)), 'dátum nélkül szól, melyik sort kell javítani');
  await setDate('0-0', day(40));
  await ad.type(`${row('0-0')} [data-uj-ar] input, ${row('0-0')} input[data-uj-ar]`, '12000');
  await ad.click('[data-uj-meg]');
  await ad.click('[data-uj-csoport-gomb]');
  await wait(400);
  ok((await dates()).join() === [day(40), day(41), day(47), day(48)].join() && (await groupNames()).join() === '3. hétvége,4. hétvége', `ajánlás: a következő nap, az új csoport egy héttel később (${(await dates()).join(', ')} | ${(await groupNames()).join(', ')})`);
  await ad.click(`${row('1-1')} [data-uj-torol]`);
  await wait(300);
  await ad.screenshot({ path: `${SHOTS}prerelease-uj-idopontok.jpg`, quality: 75 });
  ok(/3 időpont létrehozása/.test(await ad.$eval('[data-uj-letrehoz]', e => e.textContent)), 'a gomb megmondja, hány időpont jön létre');
  await ad.click('[data-uj-letrehoz]');
  await ad.waitForFunction(() => document.querySelectorAll('[data-pre-csoportnev="3. hétvége"] [data-pre-esemeny]').length === 2, { timeout: 20000 }).catch(() => {});
  const made = await db.collection('tournaments').find({ prereleaseGroup: { $in: ['3. hétvége', '4. hétvége'] } }).sort({ date: 1 }).toArray();
  ok(made.length === 3 && made.map(e => e.date).join() === [day(40), day(41), day(47)].map(x => `${x}T10:30`).join() && made.every(e => e.price === 12000) && made.every(e => e.eventType === 'prerelease' && e.category === 'Pokémon TCG' && e.max_players === 20 && e.is_open === true && e.current_players === 0 && e.store === 'debrecen'), 'egy gombra 3 időpont két csoportban');
  ok((await ad.$$('[data-pre-csoportnev="3. hétvége"] [data-pre-esemeny]')).length === 2 && (await ad.$$('[data-pre-csoportnev="4. hétvége"] [data-pre-esemeny]')).length === 1, 'a listában csoportonként látszanak');
  const bulk = (t, groups, city = 'debrecen') => adm(t, { action: 'create', city, name: 'Tömeges', groups }).then(async x => ({ status: x.status, data: await x.json() }));
  const one = (o, extra = {}) => ({ date: day(o), time: '10:30', store: 'debrecen', max: 10, ...extra });
  const half = await bulk(tok, [{ name: 'X', dates: [one(60), one(40)] }]);
  ok(half.status === 400 && half.data.errors['0-1'] && !(await db.collection('tournaments').findOne({ name: 'Tömeges' })), 'ha egy sor hibás (ott már van prerelease), egyik sem jön létre');
  const deniedBulk = [(await bulk(without, [{ name: 'X', dates: [one(60)] }])).status, (await bulk(withRight, [{ name: 'X', dates: [one(60, { store: 'miskolc' })] }], 'miskolc')).status, (await bulk(withRight, [{ name: 'X', dates: [one(60, { store: 'miskolc' })] }])).status];
  ok(deniedBulk.join() === '403,403,400' && !(await db.collection('tournaments').findOne({ name: 'Tömeges' })), `jog nélkül, más városba vagy más boltba nem lehet (${deniedBulk.join(', ')})`);
  await p.goto(`${BASE}/pokemon/prerelease-debrecen`, { waitUntil: 'networkidle2' });
  const madeId = String(made[0]._id);
  ok((await p.$eval(`[data-idopont="${madeId}"] [data-ar]`, e => e.textContent)).replace(/\s/g, ' ') === '12 000 Ft' && !(await p.$(`[data-idopont="${E1}"] [data-ar]`)), 'az ár a jelentkező oldalon: 12 000 Ft (ahol nincs megadva, ott semmi)');
  const evHtml = (await (await fetch(`${BASE}/esemeny/${madeId}`)).text()).replace(/\u00a0/g, ' ');
  ok(evHtml.includes('12 000 Ft') && /"price":12000,"priceCurrency":"HUF"/.test(evHtml), 'az ár az esemény oldalán és a Google-adatokban is');
  ok([await act(tok, 'EDIT_TOURNAMENT', { id: madeId, price: '9500' }), await act(tok, 'EDIT_TOURNAMENT', { id: madeId, price: 'ingyen' })].join() === '200,200' && (await db.collection('tournaments').findOne({ _id: made[0]._id })).price === 9500, 'az ár utólag szerkeszthető, hibás érték nem menthető');
  ok((await p.$$eval('[data-csoport]', els => els.map(e => e.dataset.csoport))).filter(x => /^[34]\. hétvége$/.test(x)).length === 2, 'az új csoportok rögtön a jelentkező oldalon vannak');
  // szerkesztés a prerelease oldalról: a típus és a játék fix, nincs decklist, külső link és kötetlen létszám
  const visible = (id) => ad.$eval(id, e => !!e.closest('.ant-form-item')?.offsetParent).catch(() => null);
  await ad.bringToFront();
  await ad.click(`[data-pre-esemeny="${E1}"] [data-pre-szerkeszt]`);
  await ad.waitForSelector('#prereleaseGroup', { timeout: 15000 }).catch(() => {});
  await wait(500);
  const seenFields = Object.fromEntries(await Promise.all(['eventType', 'category', 'decklistEnabled', 'external_url', 'isOpenAttendance', 'max_players', 'prereleaseGroup', 'store'].map(async id => [id, await visible(`#${id}`)])));
  ok(['eventType', 'category', 'decklistEnabled', 'external_url', 'isOpenAttendance'].every(k => seenFields[k] === false) && ['max_players', 'prereleaseGroup', 'store'].every(k => seenFields[k] === true), `szerkesztéskor csak a prerelease mezői látszanak (${JSON.stringify(seenFields)})`);
  await ad.screenshot({ path: `${SHOTS}prerelease-szerkesztes.jpg`, quality: 75 });
  await ad.keyboard.press('Escape');
  await wait(400);
  const forced = [await act(tok, 'EDIT_TOURNAMENT', { id: E1, decklistEnabled: true, external_url: 'https://example.com/x', isExternalEvent: true }), await act(tok, 'EDIT_TOURNAMENT', { id: E1, isOpenAttendance: true }), await act(tok, 'EDIT_TOURNAMENT', { id: E1, max_players: 0 })];
  const e1 = await db.collection('tournaments').findOne({ name: 'Prerelease szombat' });
  ok(forced.join() === '200,400,400' && e1.decklistEnabled === false && !e1.external_url && !e1.isExternalEvent && !e1.isOpenAttendance && e1.max_players === 2, `a szerver sem ment decklistet, külső linket vagy kötetlen létszámot (${forced.join(', ')})`);

  // az oldal ki- és bekapcsolása városonként
  await ad.click('[data-pre-nyitva]');
  await ad.waitForSelector('[data-pre-kikapcsolva]', { timeout: 15000 }).catch(() => {});
  await p.goto(`${BASE}/pokemon/prerelease-debrecen`, { waitUntil: 'networkidle2' });
  const offHtml = await p.content();
  ok(!!(await p.$('[data-kikapcsolva]')) && !(await p.$('[data-idopont]')) && !offHtml.includes('Prerelease vasárnap'), 'kikapcsolva az oldalon csak üzenet van, az időpontok és a nevek nem mennek ki');
  ok((await api({ action: 'register', ...person(8), eventIds: [E2] }, '10.7.0.8')).data.code === 'OFF', 'kikapcsolva a szerver sem fogad jelentkezést');
  await p.goto(`${BASE}/pokemon/prerelease-miskolc`, { waitUntil: 'networkidle2' });
  ok(!!(await p.$('[data-idopont]')), 'a miskolci oldal közben működik');
  ok((await adm(tok, { city: 'debrecen', maxChoices: 3, onePerGroup: false })).status === 200 && (await db.collection('settings').findOne({ _id: 'prerelease' })).cities.debrecen.open === false, 'a szabály mentése nem kapcsolja vissza');
  ok((await adm(without, { city: 'debrecen', action: 'open', open: true })).status === 403, 'jog nélkül nem kapcsolható');
  await ad.click('[data-pre-kikapcsolva] button');
  await ad.waitForFunction(() => !document.querySelector('[data-pre-kikapcsolva]'), { timeout: 15000 }).catch(() => {});
  await p.goto(`${BASE}/pokemon/prerelease-debrecen`, { waitUntil: 'networkidle2' });
  ok(!!(await p.$('[data-idopont]')), 'visszakapcsolva újra ott vannak az időpontok');

  const adPhone = await page(b, tok, 402, 874);
  await adPhone.goto(`${BASE}/admin/prerelease?varos=debrecen`, { waitUntil: 'networkidle2' });
  await adPhone.waitForSelector('[data-pre-varos="debrecen"]', { timeout: 30000 }).catch(() => {});
  const small = await adPhone.$$eval('[data-prerelease-admin] button:not([role="switch"]), [data-prerelease-admin] a', els => els.filter(e => e.getBoundingClientRect().height < 44 && !e.closest('.ant-input-number')).map(e => e.textContent));
  ok(small.length === 0 && await adPhone.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `az admin telefonon: minden gomb legalább 44 px, nincs vízszintes görgetés (${small.join(', ')})`);
  await adPhone.screenshot({ path: `${SHOTS}prerelease-admin-telefon.jpg`, quality: 70, fullPage: true });
  await adPhone.click('[data-pre-uj]');
  await adPhone.waitForSelector('[data-uj-idopontok]', { timeout: 15000 }).catch(() => {});
  await wait(600);
  const tiny = await adPhone.$$eval('.ant-modal button:not(.ant-modal-close), .ant-modal input:not([type="search"])', els => els.filter(e => e.offsetParent && !e.closest('.ant-input-number, .ant-select') && e.getBoundingClientRect().height < 40).map(e => e.outerHTML.slice(0, 80)));
  ok(tiny.length === 0 && await adPhone.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `az új időpontok ablaka telefonon is jó (${tiny.join(' | ')})`);
  await adPhone.screenshot({ path: `${SHOTS}prerelease-uj-telefon.jpg`, quality: 75 });
  await adPhone.close();
  // az eseménynél a csoport menthető
  const add = await fetch(`${BASE}/api/actions`, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: `tavern_session=${tok}` }, body: JSON.stringify({ actionType: 'ADD_TOURNAMENT', payload: { name: 'Új prerelease', category: 'Pokémon TCG', store: 'debrecen', date: `${day(30)}T10:00`, max_players: 20, eventType: 'prerelease', prereleaseGroup: '3. hétvége' } }) });
  ok(add.status === 200 && (await db.collection('tournaments').findOne({ name: 'Új prerelease' }))?.prereleaseGroup === '3. hétvége', 'új prerelease esemény csoporttal menthető');
  // eseményűrlap: Pokémonnál a „Prerelease” típus csak a joggal választható; ilyenkor van csoport mező a jó címmel
  for (const [t, name, expected] of [[without, 'jog nélkül', false], [withRight, 'joggal', true]]) {
    const f = await page(b, t, 1280, 900);
    await f.goto(`${BASE}/admin`, { waitUntil: 'networkidle2' });
    await f.waitForFunction(() => [...document.querySelectorAll('button')].some(x => /Új esemény/.test(x.textContent) && x.offsetParent), { timeout: 30000 }).catch(() => {});
    await f.evaluate(() => [...document.querySelectorAll('button')].find(x => /Új esemény/.test(x.textContent) && x.offsetParent)?.click());
    await f.waitForSelector('#eventType', { timeout: 15000 });
    await wait(500);
    const choose = async (id, re) => {
      await f.click(`#${id}`);
      await wait(400);
      const texts = await f.$$eval('.ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option', els => els.map(e => e.textContent));
      await f.evaluate((src) => [...document.querySelectorAll('.ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option')].find(e => new RegExp(src).test(e.textContent))?.click(), re.source);
      await wait(400);
      return texts;
    };
    await choose('category', /Pokémon/);
    const types = await choose('eventType', expected ? /^Prerelease$/ : /^Verseny$/);
    ok(types.includes('Verseny') && types.includes('Prerelease') === expected, `eseményűrlap ${name}: a Prerelease típus ${expected ? 'választható' : 'nem választható'} (${types.join(', ')})`);
    ok(!!(await f.$('#prereleaseGroup')) === expected, `eseményűrlap ${name}: csoport mező ${expected ? 'van' : 'nincs'}`);
    if (expected) await f.screenshot({ path: `${SHOTS}prerelease-urlap.jpg`, quality: 60 });
    const pr = await page(b, t, 1280, 900);
    await pr.goto(`${BASE}/admin?lap=tovabbiak`, { waitUntil: 'networkidle2' });
    await wait(800);
    ok(!!(await pr.$('a[href="/admin/prerelease"]')) === expected, `Továbbiak ${name}: a Pokémon prerelease menüpont ${expected ? 'látszik' : 'nem látszik'}`);
    await pr.goto(`${BASE}/admin?lap=esemenyek`, { waitUntil: 'networkidle2' }); // a fület a lap megjegyzi
    await pr.waitForSelector('nav[aria-label="Gyors gombok"]', { timeout: 30000 });
    ok(!!(await pr.$('nav[aria-label="Gyors gombok"] a[href="/admin/prerelease"]')) === expected, `gyors gomb ${name}: a Pokémon prerelease ${expected ? 'látszik' : 'nem látszik'}`);
    if (expected) {
      await pr.screenshot({ path: `${SHOTS}prerelease-gyorsgomb.jpg`, quality: 60 });
      await pr.goto(`${BASE}/admin/prerelease`, { waitUntil: 'networkidle2' });
      await pr.waitForSelector('[data-pre-varos="debrecen"]', { timeout: 30000 }).catch(() => {});
      ok(!!(await pr.$('[data-pre-varos="debrecen"]')) && !(await pr.$('[data-pre-valaszto]')) && !(await pr.$('[data-pre-valto]')), 'akinek csak a debreceni boltok vannak meg: választó nélkül rögtön Debrecen');
    }
    await pr.close(); await f.close();
  }
  // prerelease jog Pokémon játékjog nélkül: a gomb sem látszik
  const g = await page(b, noGame, 1280, 900);
  await g.goto(`${BASE}/admin`, { waitUntil: 'networkidle2' });
  await g.waitForSelector('nav[aria-label="Gyors gombok"]', { timeout: 30000 });
  ok(!(await g.$('a[href="/admin/prerelease"]')), 'Pokémon játékjog nélkül a gomb sem látszik');
  await g.close();
  ok(warns.length === 0, `az admin oldalon nincs konzolhiba ${warns[0] || ''}`);
  console.log('  böngészőhibák:', [...p.errs, ...ad.errs].join(' | ') || 'nincs');
} finally {
  await b.close(); await smtp.close(); await client.close(); summary();
}
