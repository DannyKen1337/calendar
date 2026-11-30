// Asztalfoglalás: a döntésről szóló levél szerkeszthető (2026-11-30). Az Elfogadás / Elutasítás / Lemondás gomb előre megírt
// levelet nyit (tárgy, szöveg, élő előnézet, „Alapszöveg visszaállítása”), az aláírás „Üdv: / név / Tavern”
// (lib/mailSignature.js); a „… és küldés” dönt és elküldi a (szerkesztett) levelet, a feladónév „<név> – Tavern”.
// A kártyán az elküldött levél lenyitható. A „Mégse” nem dönt. Hamis SMTP-szerverrel (levelezős kör).
import { openDb, token, browser, page, ok, summary, wait, SHOTS, BASE } from './lib.mjs';
import { startSmtp } from './fake-smtp.mjs';

const { client, db } = await openDb();
const pad = (n) => String(n).padStart(2, '0');
const day = (o) => { const d = new Date(); d.setDate(d.getDate() + o); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const owner = (await db.collection('users').insertOne({ username: 'FoglalasTulaj', fullName: 'Foglaló Tamás', email: 'tulaj@pelda.hu', password: 'x', role: 'owner', lastSeenChangelog: '9999' })).insertedId;
const ids = (await db.collection('table_bookings').insertMany([
  { name: 'Asztal Anna', email: 'anna@pelda.hu', phone: '+36301112222', store: 'debrecen', date: day(3), from: '16:00', to: '19:00', maxPeople: 5, status: 'pending', createdAt: new Date() },
  { name: 'Asztal Béla', email: 'bela@pelda.hu', phone: '+36301113333', store: 'debrecen', date: day(4), from: '16:00', to: '19:00', maxPeople: 3, status: 'pending', createdAt: new Date() },
])).insertedIds;
const smtp = await startSmtp();
const mailFor = async (addr) => { for (let i = 0; i < 50; i++) { const m = (await smtp.mails()).find(x => x.to.includes(addr)); if (m) return m; await wait(200); } return null; };
const own = await token(owner, 'FoglalasTulaj', 'owner');
const setText = (p, sel, v) => p.$eval(sel, (el, val) => { const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set; set.call(el, val); el.dispatchEvent(new Event('input', { bubbles: true })); }, v);

const b = await browser();
try {
  const p = await page(b, own, 402, 874);
  await p.goto(`${BASE}/admin?lap=foglalasok`, { waitUntil: 'networkidle2', timeout: 240000 });
  await p.waitForSelector('[data-foglalas-elfogad]', { timeout: 60000 });
  const card = (name) => p.evaluateHandle((n) => [...document.querySelectorAll('article')].find(a => a.textContent.includes(n)), name);

  // Mégse: nem dönt
  await (await (await card('Asztal Anna')).$('[data-foglalas-elfogad]')).click();
  await p.waitForSelector('[data-foglalas-level]', { timeout: 15000 });
  const draft = await p.$eval('[data-foglalas-szoveg]', t => t.value);
  ok(/^Kedves Asztal Anna!/.test(draft) && /elfogadtuk/.test(draft) && /Tavern Debrecen/.test(draft) && /5 főre/.test(draft) && /Üdv:\nFoglaló Tamás\nTavern$/.test(draft), 'az elfogadás előre megírt levelet nyit: név, bolt, időpont, létszám, aláírás „Üdv: / név / Tavern”');
  ok(/Kedves Asztal Anna!/.test(await p.$eval('[data-foglalas-level]', el => el.innerText)), 'élő előnézet');
  await wait(700); // a nyíló ablak animációja
  await p.screenshot({ path: `${SHOTS}asztalfoglalas-level.jpg`, quality: 60 });
  await p.evaluate(() => [...document.querySelectorAll('.ant-modal-footer button')].find(x => x.textContent.trim() === 'Mégse').click());
  await wait(500);
  ok((await db.collection('table_bookings').findOne({ _id: ids[0] })).status === 'pending', 'a Mégse nem dönt');

  // szerkesztett levéllel elfogadva
  await (await (await card('Asztal Anna')).$('[data-foglalas-elfogad]')).click();
  await p.waitForSelector('[data-foglalas-szoveg]', { timeout: 15000 });
  await setText(p, '[data-foglalas-szoveg]', 'Kedves Anna!\n\nA hátsó nagy asztalt készítjük elő nektek.\n\nÜdv:\nFoglaló Tamás\nTavern');
  await wait(200);
  ok(/A hátsó nagy asztalt/.test(await p.$eval('[data-foglalas-level]', el => el.innerText)), 'az előnézet követi a szerkesztést');
  await p.click('[data-foglalas-kuld]');
  const m1 = await mailFor('anna@pelda.hu');
  ok(!!m1 && /elfogadtuk/.test(m1.subject) && /A hátsó nagy asztalt készítjük elő nektek\./.test(m1.text) && !/szeretettel várunk/.test(m1.text) && /Üdv:\nFoglaló Tamás\nTavern/.test(m1.text), 'a szerkesztett levél ment ki, az aláírással');
  ok(m1?.from?.name === 'Foglaló Tamás – Tavern', `a feladó a szervező neve (${m1?.from?.name})`);
  const doc = await db.collection('table_bookings').findOne({ _id: ids[0] });
  ok(doc.status === 'accepted' && doc.seats === 5 && /hátsó nagy asztalt/.test(doc.decisionMail?.body || '') && doc.decisionMail?.by === 'Foglaló Tamás', 'elfogadva, a levél elmentve a foglaláshoz');
  await p.waitForSelector('[data-foglalas-level-kiment]', { timeout: 20000 }).catch(() => {});
  ok(!!(await p.$('[data-foglalas-level-kiment]')), 'a kártyán lenyitható az elküldött levél');

  // elutasítás az alapszöveggel
  await (await (await card('Asztal Béla')).$('[data-foglalas-elutasit]')).click();
  await p.waitForSelector('[data-foglalas-kuld]', { timeout: 15000 });
  ok(/Elutasítás és küldés/.test(await p.$eval('[data-foglalas-kuld]', el => el.textContent)), 'a gomb: „Elutasítás és küldés”');
  await p.click('[data-foglalas-kuld]');
  const m2 = await mailFor('bela@pelda.hu');
  ok(!!m2 && /nem tudjuk teljesíteni/.test(m2.subject) && /\/asztalfoglalas\?bolt=debrecen/.test(m2.text) && /Üdv:\nFoglaló Tamás\nTavern/.test(m2.text), 'az elutasító alaplevél: link egy másik időponthoz, aláírás');

  // API: üres szöveggel hiba; levél nélkül az alapszöveg megy
  const id3 = (await db.collection('table_bookings').insertOne({ name: 'Api Áron', email: 'aron@pelda.hu', phone: '+36301114444', store: 'debrecen', date: day(5), from: '16:00', to: '19:00', maxPeople: 2, status: 'pending', createdAt: new Date() })).insertedId;
  const post = (payload) => fetch(`${BASE}/api/actions`, { method: 'POST', headers: { Cookie: `tavern_session=${own}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ actionType: 'TABLE_BOOKING_DECIDE', payload }) });
  ok((await post({ id: String(id3), decision: 'reject', mail: { subject: 'x', body: '' } })).status === 400, 'üres levélszöveggel nem dönt');
  ok((await post({ id: String(id3), decision: 'reject' })).status === 200 && /nem tudjuk teljesíteni/.test((await mailFor('aron@pelda.hu'))?.subject || ''), 'levél nélkül (régi kliens) az alaplevél megy');
  console.log('  böngészőhibák:', p.errs.join(' | ') || 'nincs');
} finally {
  await b.close(); await smtp.close(); await client.close(); summary();
}
