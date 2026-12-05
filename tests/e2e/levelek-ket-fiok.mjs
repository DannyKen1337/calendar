// Két postafiók (2026-12-05, a felhasználó kérése): info@ (előrendelés, „Írj nekünk”, asztalfoglalás) és organized.play@
// (jelentkezés, várólista, prerelease, a jelentkezőknek írt üzenetek). Hamis SMTP- és IMAP-szerverrel (egy szerver, két fiók):
// melyik levél melyik címről megy, a válasz melyik postafiókba jön vissza, a Beérkezett levelek mindkettőt mutatja, jelölve,
// és a válasz abból a fiókból megy, amelyikbe a levél jött.
import MailComposer from 'nodemailer/lib/mail-composer/index.js';
import { openDb, token, browser, page, ok, summary, wait, SHOTS, BASE } from './lib.mjs';
import { startSmtp } from './fake-smtp.mjs';
import { startImap } from './fake-imap.mjs';

const INFO = 'info@teszt.hu', OP = 'organized.play@teszt.hu';
const { client, db } = await openDb();
const owner = (await db.collection('users').insertOne({ username: 'Tulaj', email: 'o@x.hu', password: 'x', role: 'owner', lastSeenChangelog: '9999' })).insertedId;
const tok = await token(owner, 'Tulaj', 'owner');
const pad = (n) => String(n).padStart(2, '0');
const day = (o) => { const d = new Date(); d.setDate(d.getDate() + o); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const ev = String((await db.collection('tournaments').insertOne({ name: 'Kétfiókos verseny', date: `${day(4)}T17:00`, category: 'Pokémon TCG', store: 'debrecen', max_players: 8, current_players: 0, queue_count: 0, is_open: true, createdAt: new Date() })).insertedId);

const smtp = await startSmtp();
const box = { [INFO]: { INBOX: [], Trash: [] }, [OP]: { INBOX: [], Trash: [] } };
const imap = await startImap(25877, { accounts: box });
const build = (o) => new Promise((res, rej) => new MailComposer({ date: new Date(), ...o }).compile().build((e, m) => (e ? rej(e) : res(m))));
const api = (path, body, t = tok) => fetch(`${BASE}${path}`, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', ...(t && { Cookie: `tavern_session=${t}` }) }, ...(body && { body: JSON.stringify(body) }) }).then(async r => ({ status: r.status, data: await r.json().catch(() => ({})) }));
const mailTo = async (addr, re) => { for (let i = 0; i < 60; i++) { const m = (await smtp.mails()).find(x => x.to.includes(addr) && re.test(x.subject)); if (m) return m; await wait(200); } return null; };
const cron = async () => { await db.collection('settings').updateOne({ _id: 'mailbox_sync' }, { $set: { at: new Date(0), lockUntil: new Date(0) } }, { upsert: true }); return (await fetch(`${BASE}/api/cron/mailbox`, { headers: { Authorization: 'Bearer e2e-cron-titok' } })).json(); };

const b = await browser();
try {
  // jelentkezés: a versenyek címéről
  const join = await api('/api/actions', { actionType: 'JOIN_TOURNAMENT', payload: { tournamentId: ev, username: 'bela', name: 'Kiss Béla', email: 'bela@pelda.hu' } }, null);
  const jm = await mailTo('bela@pelda.hu', /Jelentkezés/);
  ok(join.status === 200 && jm?.from?.address === OP, `a jelentkezés visszaigazolása az organized.play címről megy (${jm?.from?.address})`);
  // „Írj nekünk”: az info postafiókba, az info címről
  const contact = await api('/api/preorders/contact', { name: 'Nagy Kati', email: 'kati@pelda.hu', message: 'Mikor nyit a bolt?', source: 'weboldal' }, null);
  const cm = await mailTo(INFO, /weboldalról/);
  ok(contact.status === 200 && cm?.from?.address === INFO, `az „Írj nekünk” üzenet az info postafiókba megy, az info címről (${cm?.from?.address})`);

  // üzenet a jelentkezőnek: a versenyek címéről, a válaszcím is az övé
  const reg = await db.collection('registrations').findOne({ tournamentId: ev });
  const sent = await api('/api/messages', { actionType: 'SEND', payload: { kind: 'registration', refId: String(reg._id), text: 'Hozd a paklidat!' } });
  const um = await mailTo('bela@pelda.hu', /Tavern/);
  const thread = await db.collection('message_threads').findOne({ refId: String(reg._id) });
  ok(sent.status === 200 && um?.from?.address === OP && um.replyTo[0] === `organized.play+valasz-${thread.token}@teszt.hu`, `a jelentkezőnek írt üzenet és a válaszcíme is a versenyeké (${um?.from?.address}, ${um?.replyTo?.[0]})`);

  // beérkező levelek mindkét postafiókba
  box[OP].INBOX.push({ uid: 1, source: await build({ from: 'Kiss Béla <bela@pelda.hu>', to: `organized.play+valasz-${thread.token}@teszt.hu`, subject: 'Re: Tavern', messageId: '<bela-valasz@pelda.hu>', text: 'Rendben, viszem!' }) });
  box[OP].INBOX.push({ uid: 2, source: await build({ from: 'Liga Iroda <liga@pelda.hu>', to: OP, subject: 'Szezon eredmények', messageId: '<liga@pelda.hu>', text: 'Csatoltuk az eredményeket.' }) });
  box[INFO].INBOX.push({ uid: 1, source: await build({ from: 'Nagyker <rendeles@nagyker.hu>', to: INFO, subject: 'Szállítás', messageId: '<nagyker@pelda.hu>', text: 'Csütörtökön jön.' }) });
  const res = await cron();
  ok(res.stored === 3 && res.replies === 1, `mindkét postafiók beolvasva (${JSON.stringify(res)})`);
  ok((await db.collection('message_threads').findOne({ _id: thread._id })).messages.some(m => m.dir === 'in' && /viszem/.test(m.text)), 'a versenyek postafiókjába jött válasz a szálba került');
  const list = (await api('/api/inbox')).data.mails || [];
  const byId = Object.fromEntries(list.map(m => [m.id, m]));
  ok(byId['<liga@pelda.hu>']?.box === OP && byId['<nagyker@pelda.hu>']?.box === INFO, 'a Beérkezett levelekben mindkettő, a postafiókkal jelölve');

  // válasz a Beérkezett levelekből: abból a fiókból, amelyikbe jött
  const r1 = await api('/api/inbox', { actionType: 'REPLY', id: '<liga@pelda.hu>', text: 'Köszönjük!' });
  const r2 = await api('/api/inbox', { actionType: 'REPLY', id: '<nagyker@pelda.hu>', text: 'Rendben.' });
  const rm1 = await mailTo('liga@pelda.hu', /Szezon/), rm2 = await mailTo('rendeles@nagyker.hu', /Szállítás/);
  ok(r1.status === 200 && r2.status === 200 && rm1?.from?.address === OP && rm2?.from?.address === INFO, `a válasz abból a postafiókból megy, amelyikbe a levél jött (${rm1?.from?.address}, ${rm2?.from?.address})`);
  ok(imap.log.filter(l => l === 'LOGIN').length >= 2 || imap.log.some(l => /^AUTHENTICATE/.test(l)), 'mindkét postafiókba belépett');

  // a felület
  const p = await page(b, tok, 402, 874);
  await p.goto(`${BASE}/admin/levelek`, { waitUntil: 'networkidle2', timeout: 240000 });
  await p.waitForSelector('[data-postafiok]', { timeout: 60000 });
  const tags = await p.$$eval('[data-postafiok]', els => els.map(e => e.textContent));
  ok(tags.includes('organized.play') && tags.includes('info'), `a listában látszik, melyik postafiókba jött (${tags.join(', ')})`);
  ok(await p.evaluate(() => document.documentElement.scrollWidth) === 402, 'telefonon nincs vízszintes görgetés');
  await p.screenshot({ path: `${SHOTS}levelek-ket-fiok.jpg`, quality: 70 });

  // a heti takarítás mindkét postafiókot nézi (régi levél nincs, de a Kukát mindkettőben megtalálja)
  const c = await fetch(`${BASE}/api/cron/cleanup`, { headers: { Authorization: 'Bearer e2e-cron-titok' } });
  ok(c.status === 200 && !(await db.collection('system_errors').countDocuments()), 'a takarítás mindkét postafiókkal hibátlan');
  console.log('  böngészőhibák:', p.errs.join(' | ') || 'nincs');
} catch (err) {
  ok(false, `megszakadt: ${err.stack}`);
  console.log(imap.log.slice(-10).join('\n'));
} finally {
  await b.close(); await imap.close(); await smtp.close(); await client.close(); summary();
}
