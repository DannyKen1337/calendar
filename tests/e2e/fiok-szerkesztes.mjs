// A fiók adatai (2026-12-01): belépési név, belépési e-mail, teljes név szerkeszthető a Felhasználók oldalon
// (UPDATE_ACCOUNT). A „Felhasználók és csoportok” joggal a szokásos szabályok szerint (a tulajdonos, a saját és a védett
// jogú fiók nem), a tulajdonos mindenkiét. Foglalt név / e-mail és hibás adat a mezőnél jelez; az új névvel lehet belépni;
// a régi e-mail címre értesítő megy. Hamis SMTP-szerverrel (levelezős kör).
import bcrypt from 'bcryptjs';
import { openDb, token, browser, page, ok, summary, wait, SHOTS, BASE } from './lib.mjs';
import { startSmtp } from './fake-smtp.mjs';

const { client, db } = await openDb();
const hash = await bcrypt.hash('Jelszo-12345', 10);
const users = db.collection('users');
const owner = (await users.insertOne({ username: 'FiokTulaj', email: 'tulaj@pelda.hu', password: hash, role: 'owner', lastSeenChangelog: '9999' })).insertedId;
const kata = (await users.insertOne({ username: 'kata99', email: 'kata@pelda.hu', password: hash, role: 'admin', features: [], lastSeenChangelog: '9999' })).insertedId;
await users.insertOne({ username: 'foglalt', email: 'foglalt@pelda.hu', password: hash, role: 'admin', features: [], lastSeenChangelog: '9999' });
const manager = (await users.insertOne({ username: 'Kezelo', email: 'kezelo@pelda.hu', password: hash, role: 'admin', features: ['users'], lastSeenChangelog: '9999' })).insertedId;
const prot = (await users.insertOne({ username: 'Levelezo', email: 'lev@pelda.hu', password: hash, role: 'admin', features: ['mailbox'], lastSeenChangelog: '9999' })).insertedId;
const smtp = await startSmtp();
const own = await token(owner, 'FiokTulaj', 'owner');
const mgr = await token(manager, 'Kezelo', 'admin');
const act = (t, payload) => fetch(`${BASE}/api/admin-users`, { method: 'POST', headers: { Cookie: `tavern_session=${t}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ actionType: 'UPDATE_ACCOUNT', payload }) }).then(async r => ({ status: r.status, data: await r.json().catch(() => ({})) }));
const login = (loginId) => fetch(`${BASE}/api/auth`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'login', loginId, password: 'Jelszo-12345' }) }).then(r => r.status);

const b = await browser();
try {
  // --- a felületen (tulajdonos) ---
  const p = await page(b, own, 1280, 900);
  await p.goto(`${BASE}/admin/felhasznalok`, { waitUntil: 'networkidle2', timeout: 240000 });
  await p.waitForSelector('[data-nev-szerk]', { timeout: 30000 });
  const pen = await p.evaluate(() => { const btn = [...document.querySelectorAll('[data-nev-szerk]')].find(x => /kata99/.test(x.getAttribute('aria-label'))); const card = btn.closest('.rounded-xl'); const r = btn.getBoundingClientRect(), c = card.getBoundingClientRect(); return { w: r.width, h: r.height, right: c.right - r.right, top: r.top - c.top }; });
  ok(pen.w >= 44 && pen.h >= 44 && pen.right < 24 && pen.top < 24, `a ceruza nagy (44 px) és a kártya jobb felső sarkában (${JSON.stringify(pen)})`);
  await p.evaluate(() => [...document.querySelectorAll('[data-nev-szerk]')].find(x => /kata99/.test(x.getAttribute('aria-label'))).closest('.rounded-xl').scrollIntoView({ block: 'center' }));
  await p.screenshot({ path: `${SHOTS}fiok-kartya.jpg`, quality: 60 });
  await p.evaluate(() => [...document.querySelectorAll('[data-nev-szerk]')].find(x => /kata99/.test(x.getAttribute('aria-label')))?.click());
  await p.waitForSelector('[data-fiok-nev]', { visible: true, timeout: 10000 });
  ok(await p.$eval('[data-fiok-nev]', i => i.value) === 'kata99' && await p.$eval('[data-fiok-email]', i => i.value) === 'kata@pelda.hu', 'az ablak a fiók jelenlegi adataival nyílik');
  // foglalt név: a mezőnél jelez
  await p.$eval('[data-fiok-nev]', i => { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(i, ''); i.dispatchEvent(new Event('input', { bubbles: true })); });
  await p.type('[data-fiok-nev]', 'Foglalt');
  await p.click('[data-nev-mentes]');
  await wait(900);
  ok(/már foglalt/.test(await p.$eval('[data-fiok-szerk]', el => el.innerText)), 'foglalt felhasználónév: a mezőnél jelez (kis/nagybetű nem számít)');
  await p.$eval('[data-fiok-nev]', i => { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(i, ''); i.dispatchEvent(new Event('input', { bubbles: true })); });
  await p.type('[data-fiok-nev]', 'kata.kovacs');
  await p.$eval('[data-fiok-email]', i => { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(i, ''); i.dispatchEvent(new Event('input', { bubbles: true })); });
  await p.type('[data-fiok-email]', 'Kata.Uj@Pelda.hu');
  await p.type('[data-nev-mezo]', 'Kovács Kata');
  await p.screenshot({ path: `${SHOTS}fiok-szerkesztes.jpg`, quality: 60 });
  await p.click('[data-nev-mentes]');
  await wait(1200);
  const k = await users.findOne({ _id: kata });
  ok(k.username === 'kata.kovacs' && k.email === 'kata.uj@pelda.hu' && k.fullName === 'Kovács Kata', `mentve: belépési név, e-mail (kisbetűvel), teljes név (${k.username}, ${k.email})`);
  ok(!!(await db.collection('audit_logs').findOne({ action: 'FIÓK', details: /kata99 adatai: felhasználónév: kata99 → kata\.kovacs; e-mail: kata@pelda\.hu → kata\.uj@pelda\.hu/ })), 'naplózva, régi → új');
  let notice = null;
  for (let i = 0; i < 40 && !notice; i++) { notice = (await smtp.mails()).find(m => m.to.includes('kata@pelda.hu')); if (!notice) await wait(200); }
  ok(!!notice && /Megváltozott a fiókod e-mail címe/.test(notice.subject) && /kata\.uj@pelda\.hu/.test(notice.text), 'a régi e-mail címre értesítő ment');
  ok(await login('kata.kovacs') === 200 && await login('kata.uj@pelda.hu') === 200 && await login('kata99') === 401, 'az új névvel és az új e-mail címmel lehet belépni, a régivel nem');

  // --- a szerver ellenőrzései ---
  ok((await act(own, { userId: String(kata), username: 'x', email: 'kata.uj@pelda.hu' })).data.field === 'username', 'túl rövid név: hiba a név mezőnél');
  ok((await act(own, { userId: String(kata), username: 'kata.kovacs', email: 'nem-email' })).data.field === 'email', 'hibás e-mail: hiba az e-mail mezőnél');
  ok((await act(own, { userId: String(kata), username: 'kata.kovacs', email: 'foglalt@pelda.hu' })).data.field === 'email', 'foglalt e-mail: hiba az e-mail mezőnél');
  // a felhasználókezelő: sima szervezőt igen, a tulajdonost, a sajátját és a védett jogú fiókot nem
  ok((await act(mgr, { userId: String(kata), username: 'kata.k', email: 'kata.uj@pelda.hu', fullName: 'Kovács Kata' })).status === 200, 'a „Felhasználók és csoportok” joggal sima szervező fiókja szerkeszthető');
  ok((await act(mgr, { userId: String(owner), username: 'Atvett', email: 'tulaj@pelda.hu' })).status === 403, 'a tulajdonos fiókja nem');
  ok((await act(mgr, { userId: String(manager), username: 'Kezelo2', email: 'kezelo@pelda.hu' })).status === 403, 'a saját fiókja nem');
  ok((await act(mgr, { userId: String(prot), username: 'Lev2', email: 'lev@pelda.hu' })).status === 403, 'a védett jogú (pl. Beérkezett levelek) fiók nem');
  // a tulajdonos a sajátját is
  ok((await act(own, { userId: String(owner), username: 'FiokTulaj', email: 'tulaj2@pelda.hu' })).status === 200 && (await users.findOne({ _id: owner })).email === 'tulaj2@pelda.hu', 'a tulajdonos a saját fiókját is szerkesztheti');
  console.log('  böngészőhibák:', p.errs.join(' | ') || 'nincs');
} finally {
  await b.close(); await smtp.close(); await client.close(); summary();
}
