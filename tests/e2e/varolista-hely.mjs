// Várólista helye (2026-12-01, a felhasználó kérése): a várólistás jelentkező látja, hányadik a sorban – a sikeroldalon,
// a visszaigazoló levélben, a leiratkozó oldalon (mindig a mostani hely), és a nyilvános listában sorszámmal. Ha valaki
// előtte leiratkozik vagy előlép, a helye eggyel előrébb kerül. Hamis SMTP (levelezős kör).
import { openDb, browser, page, ok, summary, wait, SHOTS, BASE } from './lib.mjs';
import { startSmtp } from './fake-smtp.mjs';

const { client, db } = await openDb();
const pad = (n) => String(n).padStart(2, '0');
const day = (o) => { const d = new Date(); d.setDate(d.getDate() + o); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const ev = String((await db.collection('tournaments').insertOne({ name: 'Sorbanállós verseny', date: `${day(5)}T17:00`, category: 'Pokémon TCG', store: 'debrecen', max_players: 1, current_players: 0, queue_count: 0, is_open: true, createdAt: new Date() })).insertedId);
const smtp = await startSmtp();
const post = (body) => fetch(`${BASE}/api/actions`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(async r => ({ status: r.status, data: await r.json().catch(() => ({})) }));
const join = (username, name, email) => post({ actionType: 'JOIN_TOURNAMENT', payload: { tournamentId: ev, username, name, email } });
const mailTo = async (addr, re) => { for (let i = 0; i < 50; i++) { const m = (await smtp.mails()).find(x => x.to.includes(addr) && re.test(x.subject)); if (m) return m; await wait(200); } return null; };
const reg = (username) => db.collection('registrations').findOne({ tournamentId: ev, username });

const b = await browser();
try {
  const a = await join('aktiv', 'Aktív Anna', 'anna@pelda.hu');
  ok(a.data.isQueue === false && !a.data.queuePosition, 'az első bejut (nincs várólista-hely)');
  const q1 = await join('varo1', 'Első Várakozó', 'v1@pelda.hu');
  ok(q1.data.isQueue === true && q1.data.queuePosition === 1, `az első várakozó: 1. hely (${q1.data.queuePosition})`);

  // a jelentkezési oldalon: a sikerképernyőn a hely
  const p = await page(b, null, 402, 874);
  await p.goto(`${BASE}/jelentkezes/${ev}`, { waitUntil: 'networkidle2', timeout: 240000 });
  await p.type('#reg-username', 'varo2');
  await p.type('#reg-name', 'Második Várakozó');
  await p.type('#reg-email', 'v2@pelda.hu');
  for (const box of await p.$$('form input[type="checkbox"]')) await box.click();
  await p.evaluate(() => [...document.querySelectorAll('button')].find(x => x.type === 'submit')?.click());
  await p.waitForSelector('[data-varolista-hely]', { timeout: 20000 }).catch(() => {});
  const shown = await p.$eval('[data-varolista-hely]', e => e.textContent).catch(() => '');
  ok(/Jelenleg 2\. vagy a várólistán\./.test(shown), `a sikerképernyőn: „${shown}”`);
  await p.screenshot({ path: `${SHOTS}varolista-hely.jpg`, quality: 60 });

  // levél
  const m1 = await mailTo('v1@pelda.hu', /Jelentkezés/);
  const m2 = await mailTo('v2@pelda.hu', /Jelentkezés/);
  ok(/Jelenleg 1\. vagy a várólistán/.test(m1?.text || '') && /Jelenleg 2\. vagy a várólistán/.test(m2?.text || ''), 'a visszaigazoló levélben a hely (1. és 2.)');
  ok(!/vagy a várólistán/.test((await mailTo('anna@pelda.hu', /Jelentkezés/))?.text || ''), 'a bejutottnak nincs várólista-hely a levélben');

  // nyilvános lista: sorszámmal
  await p.goto(`${BASE}/esemeny/${ev}`, { waitUntil: 'networkidle2' });
  const nums = await p.$$eval('[data-varolista-sorszam]', els => els.map(e => e.textContent));
  ok(nums.join(' | ') === '1. varo1 | 2. varo2', `az eseményoldalon a várólista sorszámmal (${nums.join(' | ')})`);

  // leiratkozó oldal: a mostani hely; ha előtte valaki kiesik, előrébb lép
  const r2 = await reg('varo2');
  const page2 = async () => { await p.goto(`${BASE}/leiratkozas?token=${encodeURIComponent(r2.cancelToken)}`, { waitUntil: 'networkidle2' }); return p.$eval('[data-varolista-hely]', e => e.textContent).catch(() => ''); };
  ok(/Jelenleg 2\. vagy a várólistán/.test(await page2()), 'a leiratkozó oldalon a hely (2.)');
  const r1 = await reg('varo1');
  ok((await post({ actionType: 'UNSUBSCRIBE_BY_TOKEN', payload: { token: r1.cancelToken } })).status === 200, 'az előtte álló leiratkozik');
  ok(/Jelenleg 1\. vagy a várólistán/.test(await page2()), 'a helye eggyel előrébb került (1.)');
  const ra = await reg('aktiv');
  await post({ actionType: 'UNSUBSCRIBE_BY_TOKEN', payload: { token: ra.cancelToken } });
  await wait(500);
  const now = await reg('varo2');
  ok(['Aktív', 'Active'].includes(now.status) && !(await page2()), 'előlépett: már nincs várólista-hely, biztos helye van');
  console.log('  böngészőhibák:', p.errs.join(' | ') || 'nincs');
} finally {
  await b.close(); await smtp.close(); await client.close(); summary();
}
