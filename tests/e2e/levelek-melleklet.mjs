// A beérkezett levelek mellékletei végig, valódi IMAP-kapcsolattal (tests/e2e/fake-imap.mjs): a levelek a postafiókból jönnek, a
// képek és a PDF a Beérkezett leveleknél és az Üzenetek válaszánál is megnyithatók, a fájlok a zárt tárhelyre kerülnek, és akkor is
// megnyílnak, ha a levél már nincs a postafiókban. A postafiók nem Gmail (IMAP_HOST), ahogy az átállás után lesz.
import sharp from 'sharp';
import MailComposer from 'nodemailer/lib/mail-composer/index.js';
import { openDb, token, browser, page, ok, summary, wait, SHOTS, BASE } from './lib.mjs';
import { startBlob } from './fake-blob.mjs';
import { startImap } from './fake-imap.mjs';

const { client, db } = await openDb();
const TOKEN = 'abcdef0123456789abcdef01';
const ids = (await db.collection('users').insertMany([
  { username: 'Tulaj', email: 'o@x.hu', password: 'x', role: 'owner', lastSeenChangelog: '9999' },
  { username: 'Iro', email: 'i@x.hu', password: 'x', role: 'admin', features: ['personalBasic'], lastSeenChangelog: '9999' },
  { username: 'Mas', email: 'm@x.hu', password: 'x', role: 'admin', features: ['personalBasic'], lastSeenChangelog: '9999' },
])).insertedIds;
const [owner, iro, mas] = [await token(ids[0], 'Tulaj', 'owner'), await token(ids[1], 'Iro', 'admin'), await token(ids[2], 'Mas', 'admin')];
const thread = String((await db.collection('message_threads').insertOne({ kind: 'preorder', refId: 'x', context: 'ETB előrendelés', toName: 'Kiss Anna', toEmail: 'anna@pelda.hu', createdById: String(ids[1]), createdBy: 'Iro', token: TOKEN, unread: false, createdAt: new Date(), lastAt: new Date(), messages: [{ id: 'k1', dir: 'out', text: 'Küldenél egy képet a dobozról?', at: new Date(Date.now() - 7200000), by: 'Iro' }] })).insertedId);

const build = (o) => new Promise((res, rej) => new MailComposer({ to: 'naptar@teszt.hu', date: new Date(Date.now() - 3600000), ...o }).compile().build((e, m) => (e ? rej(e) : res(m))));
const photo = (color, w = 900, h = 1200) => sharp({ create: { width: w, height: h, channels: 3, background: color, noise: { type: 'gaussian', mean: 128, sigma: 40 } } }).jpeg({ quality: 70 }).toBuffer();
const content = (txt) => { const c = `BT /F1 28 Tf 60 740 Td (${txt}) Tj ET`; return `<</Length ${c.length}>>\nstream\n${c}\nendstream`; };
const leaf = (n) => `<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Contents ${n} 0 R/Resources<</Font<</F1 7 0 R>>>>>>`;
const objs = ['<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Kids[3 0 R 4 0 R]/Count 2>>', leaf(5), leaf(6), content('Szamla 2026/1234 - 1. oldal'), content('Masodik oldal'), '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>'];
let body = '%PDF-1.4\n'; const at = [];
objs.forEach((o, i) => { at.push(body.length); body += `${i + 1} 0 obj\n${o}\nendobj\n`; });
const pdf = Buffer.from(`${body}xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${at.map(x => `${String(x).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<</Size ${objs.length + 1}/Root 1 0 R>>\nstartxref\n${body.length}\n%%EOF`);
const logo = await sharp({ create: { width: 20, height: 20, channels: 3, background: '#f00' } }).png().toBuffer();
const foto = await photo('#a33');
const big = await sharp({ create: { width: 2600, height: 2600, channels: 3, background: '#000', noise: { type: 'gaussian', mean: 128, sigma: 90 } } }).png().toBuffer();

const box = {
  INBOX: [
    { uid: 1, source: await build({ from: 'Nagyker Kft. <rendeles@nagyker.hu>', subject: 'Szamla', messageId: '<szamla@nagyker.hu>', text: 'Küldöm a számlát és a fotót.', attachments: [
      { filename: 'Számla – december.pdf', content: pdf, contentType: 'application/pdf' },
      { filename: 'csomag fotó.jpg', content: foto, contentType: 'image/jpeg' },
      { filename: 'kartya.pdf', content: '<script>alert(1)</script> ez nem pdf', contentType: 'application/pdf' },
      { filename: 'rendeles.xlsx', content: Buffer.from('PK\u0003\u0004 tablazat tartalma'), contentType: 'application/octet-stream' },
      { filename: 'arak.csv', content: Buffer.from('term\xe9k;\xe1r\r\ncsokol\xe1d\xe9;990', 'latin1'), contentType: 'text/csv' },
    ] }) },
    // iPhone: a fotó a szövegbe illesztve, név nélkül; mellette az aláírás apró képe, ami nem melléklet
    { uid: 2, source: await build({ from: 'Kiss Anna <anna@pelda.hu>', to: `naptar+valasz-${TOKEN}@teszt.hu`, subject: 'Re: ETB', messageId: '<valasz@pelda.hu>', html: '<p>Itt a doboz képe.</p><img src="cid:f1"><img src="cid:l1">', attachments: [
      { content: await photo('#36a'), cid: 'f1', contentType: 'image/jpeg', contentDisposition: 'inline', filename: false },
      { content: logo, cid: 'l1', contentType: 'image/png', contentDisposition: 'inline', filename: false },
    ] }) },
    { uid: 3, source: await build({ from: 'Foto Feri <feri@pelda.hu>', subject: 'Nagy kep', messageId: '<nagy@pelda.hu>', text: 'Ez egy nagy levél szövege.', attachments: [{ filename: 'plakat.png', content: big, contentType: 'image/png' }] }) },
    { uid: 4, source: await build({ from: 'Sima Sara <sara@pelda.hu>', subject: 'Kerdes', messageId: '<sima@pelda.hu>', text: 'Meddig vagytok nyitva?' }) },
  ],
  Archive: [],
  Trash: [],
};
ok(box.INBOX[2].source.length > 8 * 1024 * 1024, `a nagy levél 8 MB felett van (${Math.round(box.INBOX[2].source.length / 1048576)} MB)`);

const blob = await startBlob(25876, { host: 'https://mentes.private.blob.vercel-storage.com/' });
const imap = await startImap(25877, { box });
const req = (path, t) => fetch(`${BASE}${path}`, { headers: t ? { Cookie: `tavern_session=${t}` } : {} });
const file = (id, n, extra = '') => `/api/inbox/melleklet?id=${encodeURIComponent(id)}${n === null ? '' : `&n=${n}`}${extra}`;
const cron = async () => { await db.collection('settings').updateOne({ _id: 'mailbox_sync' }, { $set: { at: new Date(0), lockUntil: new Date(0) } }); const r = await fetch(`${BASE}/api/cron/mailbox`, { headers: { Authorization: 'Bearer e2e-cron-titok' } }); return r.json(); };
const b = await browser();
try {
  const first = await cron();
  const mails = await db.collection('inbox_mails').find().sort({ uid: 1 }).toArray();
  ok(mails.length === 4, `a 4 levél beérkezett egy nem Gmail postafiókból (${JSON.stringify(first)})`);
  ok(mails[0].attachments.length === 5 && mails[0].attachments.every(a => a.path?.startsWith('levelek/')), 'a mellékletek a beolvasáskor a zárt tárhelyre kerültek');
  ok(mails[1].attachments.length === 1 && mails[1].attachments[0].filename === 'kép-1.jpg', 'a szövegbe illesztett fotó is melléklet, az aláírás apró képe nem');
  ok(mails[2].attachments[0]?.filename === 'plakat.png' && /nagy levél szövege/.test(mails[2].text) && !mails[2].tooBig, 'a 8 MB feletti levél szövege és képe is megvan');
  ok(!mails[3].filesAt && blob.state.blobs.size === 7, `csak a mellékletek mentődtek (${blob.state.blobs.size})`);
  ok(!/"content"/.test(JSON.stringify(mails)), 'a fájlok tartalma nincs az adatbázisban');

  // a fájlok: pontos tartalom, biztonságos típus
  const A = '<szamla@nagyker.hu>';
  const r0 = await req(file(A, 0), owner);
  ok(r0.status === 200 && r0.headers.get('content-type') === 'application/pdf' && /^inline/.test(r0.headers.get('content-disposition')) && Buffer.from(await r0.arrayBuffer()).equals(pdf), 'a PDF bájtra pontosan megjön, megnyitható');
  ok(decodeURIComponent(/filename\*=UTF-8''(.+)$/.exec(r0.headers.get('content-disposition'))[1]) === 'Számla – december.pdf', 'az ékezetes fájlnév megmarad');
  const r1 = await req(file(A, 1), owner);
  ok(r1.headers.get('content-type') === 'image/jpeg' && Buffer.from(await r1.arrayBuffer()).equals(foto), 'a kép bájtra pontosan megjön');
  const r1k = await req(file(A, 1, '&kicsi=1'), owner);
  const small = Buffer.from(await r1k.arrayBuffer());
  ok(r1k.headers.get('content-type') === 'image/webp' && small.length < foto.length && (await sharp(small).metadata()).height === 480, `az előnézet kicsi (${Math.round(small.length / 1024)} KB)`);
  const r2 = await req(file(A, 2), owner);
  ok(r2.headers.get('content-type') === 'application/octet-stream' && /^attachment/.test(r2.headers.get('content-disposition')) && r2.headers.get('x-content-type-options') === 'nosniff', 'a PDF-nek álcázott fájl csak letölthető, nem nyílik meg');
  ok(/^attachment/.test((await req(file(A, 0, '&letolt=1'), owner)).headers.get('content-disposition')), 'a PDF le is tölthető');
  ok((await req(file(A, 9), owner)).status === 404 && (await req(file(A, 'x'), owner)).status === 404, 'nem létező melléklet: 404');

  // jogok
  ok((await req(file(A, 0))).status === 401, 'belépés nélkül 401');
  ok((await req(file(A, 0), iro)).status === 404 && (await req(file(A, null), iro)).status === 404, 'a „Beérkezett levelek” jog nélkül nem elérhető');
  const msg = (await db.collection('message_threads').findOne({ token: TOKEN })).messages.find(m => m.dir === 'in');
  const own = `/api/inbox/melleklet?szal=${thread}&uzenet=${encodeURIComponent(msg.id)}`;
  ok((await req(own, iro)).status === 200 && (await req(`${own}&n=0`, iro)).headers.get('content-type') === 'image/jpeg', 'a szervező a saját üzenetére jött képet jog nélkül is látja');
  ok((await req(own, mas)).status === 404 && (await req(`${own}&n=0`, mas)).status === 404, 'más szervező nem');
  ok(!JSON.stringify(await (await req('/api/messages', iro)).json()).includes('valasz@pelda.hu'), 'a levél azonosítója nem megy ki az Üzenetekben');

  // a felület gépen
  const p = await page(b, owner);
  const pdfKesz = (pg) => pg.waitForFunction(() => document.querySelector('[data-melleklet-nagyban="pdf"] [data-pdf-oldalak="2"] canvas[data-kesz]'), { timeout: 60000 });
  const tinta = (pg) => pg.$eval('[data-melleklet-nagyban] canvas', (c) => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] < 120) n++; return n; });
  await p.goto(`${BASE}/admin/levelek`, { waitUntil: 'networkidle2', timeout: 240000 });
  await p.waitForSelector(`[data-level="${A}"]`, { timeout: 60000 });
  await p.click(`[data-level="${A}"]`);
  await p.waitForSelector('[data-mellekletek="5"]', { timeout: 60000 });
  await p.waitForFunction(() => { const i = document.querySelector('[data-mellekletek] img'); return i?.complete && i.naturalWidth > 0; }, { timeout: 30000 });
  ok((await p.$$eval('[data-melleklet]', els => els.map(e => e.dataset.melleklet))).join() === 'pdf,image,file,file,text', 'a levél alatt: PDF, kép előnézettel, két csak letölthető fájl, szöveg');
  await p.screenshot({ path: `${SHOTS}melleklet-gep.jpg`, quality: 70 });
  await p.click('[data-melleklet="image"]');
  await p.waitForFunction(() => { const i = document.querySelector('[data-melleklet-nagyban="image"][open] img'); return i?.complete && i.naturalWidth === 900; }, { timeout: 30000 });
  ok(true, 'a kép koppintásra nagyban megnyílik');
  await p.keyboard.press('Escape');
  await wait(300);
  ok(!(await p.$('[data-melleklet-nagyban][open]')), 'Esc bezárja');
  const tabs = (await b.pages()).length;
  await p.click('[data-melleklet="pdf"]');
  await pdfKesz(p);
  ok((await tinta(p)) > 200 && (await b.pages()).length === tabs, 'a PDF az oldalon nyílik meg (mindkét oldala, a szövegével), letöltés és új lap nélkül');
  await p.screenshot({ path: `${SHOTS}melleklet-pdf-gep.jpg`, quality: 70 });
  const w1 = await p.$eval('[data-melleklet-nagyban] canvas', c => c.clientWidth);
  await p.click('[aria-label="Nagyítás"]');
  await wait(300); await pdfKesz(p);
  ok(await p.$eval('[data-melleklet-nagyban] canvas', c => c.clientWidth) === Math.round(w1 * 1.5), 'nagyítható');
  await p.click('[aria-label="Bezárás"]');
  await p.click('[data-melleklet="text"]');
  await p.waitForFunction(() => /termék;ár\s+csokoládé;990/.test(document.querySelector('[data-melleklet-nagyban="text"] pre')?.textContent || ''), { timeout: 20000 });
  ok(true, 'a szöveges fájl is megnyílik, a régi magyar ékezetekkel is');
  await p.click('[aria-label="Bezárás"]');

  // telefon: a nagy levél és az Üzenetek
  const ph = await page(b, owner, 402, 874);
  await ph.goto(`${BASE}/admin/levelek?level=${encodeURIComponent(A)}`, { waitUntil: 'networkidle2' });
  await ph.waitForSelector('[data-mellekletek="5"]', { timeout: 60000 });
  await wait(800);
  ok(await ph.evaluate(() => document.documentElement.scrollWidth) === 402, 'telefonon nincs vízszintes görgetés');
  ok(await ph.$$eval('[data-mellekletek] li a:last-child', els => els.every(e => e.getBoundingClientRect().width >= 44)), 'a letöltés gomb ujjal is könnyen eltalálható');
  await ph.$eval('[data-mellekletek]', e => e.scrollIntoView({ block: 'center' }));
  await wait(500);
  await ph.screenshot({ path: `${SHOTS}melleklet-telefon.jpg`, quality: 70 });
  await ph.tap('[data-melleklet="image"]');
  await ph.waitForFunction(() => { const i = document.querySelector('[data-melleklet-nagyban="image"][open] img'); return i?.complete && i.naturalWidth === 900; }, { timeout: 30000 });
  await ph.screenshot({ path: `${SHOTS}melleklet-telefon-nagyban.jpg`, quality: 70 });
  await ph.tap('[aria-label="Bezárás"]');
  await ph.tap('[data-melleklet="pdf"]');
  await pdfKesz(ph);
  ok((await tinta(ph)) > 200 && await ph.$eval('[data-melleklet-nagyban] canvas', c => c.clientWidth) === 402, 'telefonon is megnyílik a PDF, a képernyő szélességében');
  await ph.screenshot({ path: `${SHOTS}melleklet-pdf-telefon.jpg`, quality: 70 });
  await ph.tap('[aria-label="Bezárás"]');
  const other = await b.createBrowserContext();
  const m = await other.newPage();
  await m.setViewport({ width: 402, height: 874, isMobile: true, hasTouch: true });
  await other.setCookie({ name: 'tavern_session', value: iro, domain: 'localhost', path: '/' });
  await m.goto(`${BASE}/admin/uzenetek?szal=${thread}`, { waitUntil: 'networkidle2', timeout: 240000 });
  if (!(await m.$('[data-mellekletek]'))) await m.evaluate(() => [...document.querySelectorAll('button, [role="button"]')].find(x => /Kiss Anna/.test(x.textContent))?.click());
  await m.waitForFunction(() => { const i = document.querySelector('[data-mellekletek="1"] img'); return i?.complete && i.naturalWidth > 0; }, { timeout: 60000 });
  ok(true, 'az Üzeneteknél a válasz alatt látszik a kapott kép');
  await m.screenshot({ path: `${SHOTS}melleklet-uzenet.jpg`, quality: 70 });

  // régi levél (a fejlesztés előtt érkezett): csak a neve volt meg; a postafiókban közben archiválták
  box.Archive.push({ uid: 9, source: await build({ from: 'Regi <regi@pelda.hu>', subject: 'Regi', messageId: '<regi@pelda.hu>', text: 'régi', attachments: [{ filename: 'regi.pdf', content: pdf }] }) });
  await db.collection('inbox_mails').insertMany([
    { _id: '<regi@pelda.hu>', messageId: '<regi@pelda.hu>', uid: 9, from: {}, subject: 'Régi', date: new Date(Date.now() - 86400000), text: 'régi', attachments: [{ filename: 'regi.pdf', size: 300 }] },
    { _id: '<torolt@pelda.hu>', messageId: '<torolt@pelda.hu>', uid: 10, from: {}, subject: 'Törölt', date: new Date(Date.now() - 86400000), text: 'törölt', attachments: [{ filename: 'eltunt.pdf', size: 300 }] },
  ]);
  ok((await req(file('<regi@pelda.hu>', 0), owner)).headers.get('content-type') === 'application/pdf', 'a régi, archivált levél melléklete is megnyílik');
  const gone = await req(file('<torolt@pelda.hu>', null), owner);
  ok(gone.status === 404 && /már nincs meg a postafiókban/.test((await gone.json()).error), 'a postafiókból törölt levélnél érthető üzenet');
  await p.goto(`${BASE}/admin/levelek?level=${encodeURIComponent('<torolt@pelda.hu>')}`, { waitUntil: 'networkidle2' });
  await p.waitForSelector('[data-mellekletek="hiba"]', { timeout: 30000 });
  ok(/eltunt\.pdf/.test(await p.$eval('[data-mellekletek="hiba"]', e => e.textContent)), 'a fájl neve akkor is látszik');

  // postafiókváltás: a régi levelek már nincsenek az új postafiókban, a mellékletük mégis megnyílik
  box.INBOX.length = 0; box.Archive.length = 0;
  const before = imap.log.length;
  ok(Buffer.from(await (await req(file(A, 0), owner)).arrayBuffer()).equals(pdf), 'üres (új) postafióknál is megnyílik a régi melléklet');
  ok(imap.log.length === before, 'ehhez a postafiókhoz nem is kellett fordulni');

  // a takarítás a levéllel a fájljait is törli
  const d = new Date(); d.setMonth(d.getMonth() - 13);
  await db.collection('inbox_mails').updateOne({ _id: A }, { $set: { date: d } });
  const c = await fetch(`${BASE}/api/cron/cleanup`, { headers: { Authorization: 'Bearer e2e-cron-titok' } });
  const left = [...blob.state.blobs.values()].filter(x => x.pathname.startsWith('levelek/')).length;
  ok(c.status === 200 && !(await db.collection('inbox_mails').findOne({ _id: A })) && left === 3, `egy év után a levéllel a fájljai is törlődnek (maradt: ${left})`);
  const errors = await db.collection('system_errors').find().toArray();
  ok(!errors.length, `nincs szerverhiba a naplóban ${errors.map(e => `${e.source}: ${e.message} ${e.stack || ''}`).join(' | ').slice(0, 900)}`);
  console.log('  böngészőhibák:', [...p.errs, ...ph.errs].join(' | ') || 'nincs');
} catch (err) {
  ok(false, `megszakadt: ${err.stack}`);
  console.log(imap.log.slice(-8).join('\n'));
  console.log(JSON.stringify(await db.collection('system_errors').find().toArray(), null, 1).slice(0, 4000));
} finally {
  await b.close(); await imap.close(); await blob.close(); await client.close(); summary();
}
