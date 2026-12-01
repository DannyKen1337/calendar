// Előrendelés lemondása a vásárló által (2026-12-01, a felhasználó kérése): a visszaigazoló levélben termékenként lemondó
// link; a link megnyitása még nem mond le semmit (a levelezők előre megnyithatják), csak a gomb. Lemondás után a sor
// törlődik (a darab felszabadul), a naplóba bekerül, a link többé nem érvényes. Kifizetett / átadott előrendelés itt nem
// mondható le. A régi (link nélküli) sor újraküldéskor kap linket. Hamis SMTP (levelezős kör).
import { openDb, browser, page, ok, summary, wait, SHOTS, BASE } from './lib.mjs';
import { startSmtp } from './fake-smtp.mjs';

const { client, db } = await openDb();
const ins = async (doc) => String((await db.collection('preorder_products').insertOne({ category: 'Pokémon TCG', price: 19990, isOpen: true, perPersonLimit: 0, createdAt: new Date(), ...doc })).insertedId);
const A = await ins({ name: 'Lemondható doboz', stock: 2 });
const B = await ins({ name: 'Másik doboz', category: 'One Piece Card Game' });
await db.collection('preorders').insertOne({ productId: B, name: 'Régi Rita', email: 'rita@pelda.hu', phone: '+36 30 777 7777', quantity: 1, date: new Date(Date.now() - 86400000) });
let n = 0;
const pub = async (body) => {
  const r = await fetch(`${BASE}/api/preorders`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': `10.8.0.${++n}` }, body: JSON.stringify({ acceptTerms: true, phone: `+36 30 600 00${String(n).padStart(2, '0')}`, ...body }) });
  return { status: r.status, data: await r.json().catch(() => ({})) };
};
const cancelApi = (token) => fetch(`${BASE}/api/preorders/cancel`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token }) }).then(async r => ({ status: r.status, data: await r.json().catch(() => ({})) }));
const mailTo = async (smtp, email, nth = 0) => { for (let i = 0; i < 50; i++) { const list = (await smtp.mails()).filter(x => x.to.includes(email)); if (list[nth]) return list[nth]; await wait(200); } return null; };
const linksIn = (html) => [...String(html).matchAll(/href="([^"]*\/elorendeles\/lemondas\?token=[^"]+)"/g)].map(m => m[1].replace(/&amp;/g, '&'));

const smtp = await startSmtp();
const b = await browser();
try {
  ok((await pub({ name: 'Lemondó Lili', email: 'lili@pelda.hu', items: [{ productId: A, quantity: 2 }] })).status === 200, 'előrendel 2 darabot (a teljes készletet)');
  const full = await pub({ name: 'Késő Kálmán', email: 'kalman@pelda.hu', items: [{ productId: A, quantity: 1 }] });
  ok(full.status === 409, 'a következő már nem fér bele (elfogyott)');
  const mail = await mailTo(smtp, 'lili@pelda.hu');
  const links = linksIn(mail?.html);
  ok(links.length === 1 && /Ha meggondoltad magad, itt lemondhatod/.test(mail?.text || ''), `a visszaigazoló levélben lemondó link (${links.length})`);
  const row = await db.collection('preorders').findOne({ email: 'lili@pelda.hu' });
  ok(!!row?.cancelToken && links[0]?.endsWith(encodeURIComponent(row.cancelToken)), 'a link a sor saját tokenjével');

  // a link megnyitása még nem mond le
  const p = await page(b, null, 402, 874);
  await p.goto(`${BASE}/elorendeles/lemondas?token=${encodeURIComponent(row.cancelToken)}`, { waitUntil: 'networkidle2', timeout: 240000 });
  const txt = await p.evaluate(() => document.body.innerText);
  ok(/Biztosan lemondod/.test(txt) && /Lemondható doboz/.test(txt) && /2 db/.test(txt), 'a lemondó oldalon a termék és a darab');
  ok(!!(await db.collection('preorders').findOne({ _id: row._id })), 'a link megnyitása még nem mondja le');
  const btnH = await p.$eval('[data-lemondas-gomb]', e => e.getBoundingClientRect().height).catch(() => 0);
  ok(btnH >= 44 && await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'a gomb legalább 44 px, telefonon nincs vízszintes görgetés');
  await p.screenshot({ path: `${SHOTS}elorendeles-lemondas.jpg`, quality: 60 });
  await p.click('[data-lemondas-gomb]');
  await p.waitForSelector('[data-lemondva]', { timeout: 15000 }).catch(() => {});
  ok(!!(await p.$('[data-lemondva]')) && !(await db.collection('preorders').findOne({ _id: row._id })), 'a gombra lemondja: a sor törlődött');
  ok(!!(await db.collection('audit_logs').findOne({ action: 'ELŐRENDELÉS LEMONDVA', details: /Lemondó Lili lemondta: Lemondható doboz \(2 db\)/ })), 'naplózva');
  ok((await pub({ name: 'Késő Kálmán', email: 'kalman@pelda.hu', items: [{ productId: A, quantity: 1 }] })).status === 200, 'a darab felszabadult: más előrendelheti');
  await p.reload({ waitUntil: 'networkidle2' });
  ok(/már nem érvényes/.test(await p.evaluate(() => document.body.innerText)) && (await cancelApi(row.cancelToken)).status === 404, 'a link utána már nem érvényes');

  // kifizetett / átadott: itt nem mondható le
  const k = await db.collection('preorders').findOne({ email: 'kalman@pelda.hu' });
  await db.collection('preorders').updateOne({ _id: k._id }, { $set: { paidAt: new Date(), paidBy: 'x' } });
  const paid = await cancelApi(k.cancelToken);
  ok(paid.status === 409 && /kifizetted/.test(paid.data.error) && !!(await db.collection('preorders').findOne({ _id: k._id })), 'kifizetett előrendelés nem mondható le');
  await p.goto(`${BASE}/elorendeles/lemondas?token=${encodeURIComponent(k.cancelToken)}`, { waitUntil: 'networkidle2' });
  ok(!!(await p.$('[data-lemondas-tiltva]')) && !(await p.$('[data-lemondas-gomb]')), 'az oldalon is: nincs gomb, csak a magyarázat');
  ok((await cancelApi('rossz-token-rossz-token-rossz')).status === 404 && (await cancelApi('x')).status === 400, 'hibás token: nem mond le semmit');

  // régi, link nélküli sor: újraküldéskor kap linket; két terméknél termékenként
  await db.collection('preorder_products').updateOne({ _id: (await db.collection('preorder_products').findOne({ name: 'Lemondható doboz' }))._id }, { $set: { stock: 10 } });
  ok((await pub({ name: 'Régi Rita', email: 'rita@pelda.hu', items: [{ productId: B, quantity: 1 }, { productId: A, quantity: 1 }] })).status === 200, 'a régi vásárló újra elküldi két termékkel');
  const rm = (await smtp.mails()).filter(x => x.to.includes('rita@pelda.hu')).at(-1);
  ok(linksIn(rm?.html).length === 2 && /Másik doboz lemondása/.test(rm?.text || '') && !!(await db.collection('preorders').findOne({ email: 'rita@pelda.hu', productId: B }))?.cancelToken, 'két terméknél termékenként egy link, a régi sor is kapott tokent');
  console.log('  böngészőhibák:', p.errs.join(' | ') || 'nincs');
} finally {
  await b.close(); await smtp.close(); await client.close(); summary();
}
