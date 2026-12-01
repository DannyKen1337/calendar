// Várólista (2026-12-01): aki a várólistáról előlép (leiratkozás vagy létszámemelés után), e-mailt kap: „Felkerültél”, az
// esemény nevével, időpontjával, linkjével és a leiratkozó linkkel. Az előléptetés naplózva marad. Hamis SMTP (levelezős kör).
import { openDb, token, ok, summary, wait, BASE } from './lib.mjs';
import { startSmtp } from './fake-smtp.mjs';

const { client, db } = await openDb();
const pad = (n) => String(n).padStart(2, '0');
const day = (o) => { const d = new Date(); d.setDate(d.getDate() + o); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const ev = String((await db.collection('tournaments').insertOne({ name: 'Teltházas verseny', date: `${day(6)}T18:00`, category: 'Pokémon TCG', store: 'debrecen', max_players: 1, current_players: 0, queue_count: 0, is_open: true, createdAt: new Date() })).insertedId);
const owner = (await db.collection('users').insertOne({ username: 'VaroTulaj', email: 'v@pelda.hu', password: 'x', role: 'owner', lastSeenChangelog: '9999' })).insertedId;
const smtp = await startSmtp();
const post = (body, cookie) => fetch(`${BASE}/api/actions`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(cookie && { Cookie: `tavern_session=${cookie}` }) }, body: JSON.stringify(body) }).then(async r => ({ status: r.status, data: await r.json().catch(() => ({})) }));
const join = (username, name, email) => post({ actionType: 'JOIN_TOURNAMENT', payload: { tournamentId: ev, username, name, email } });
const mailTo = async (addr, re) => { for (let i = 0; i < 50; i++) { const m = (await smtp.mails()).find(x => x.to.includes(addr) && re.test(x.subject)); if (m) return m; await wait(200); } return null; };

try {
  ok((await join('elso', 'Első Elek', 'elso@pelda.hu')).data.isQueue === false, 'az első jelentkező bejut');
  ok((await join('masodik', 'Második Márta', 'marta@pelda.hu')).data.isQueue === true, 'a második várólistára kerül');
  ok((await join('harmadik', 'Harmadik Huba', 'huba@pelda.hu')).data.isQueue === true, 'a harmadik is');
  // az első leiratkozik: a második előlép, és levelet kap
  const first = await db.collection('registrations').findOne({ tournamentId: ev, username: 'elso' });
  ok((await post({ actionType: 'UNSUBSCRIBE_BY_TOKEN', payload: { token: first.cancelToken } })).status === 200, 'az első leiratkozik');
  const m = await mailTo('marta@pelda.hu', /Felkerültél/);
  ok(!!m && /Teltházas verseny/.test(m.subject) && /várólistáról felkerültél/.test(m.text) && new RegExp(`/esemeny/${ev}`).test(m.text) && /\/leiratkozas\?token=/.test(m.html), `az előlépő levelet kap: esemény, link, leiratkozó link (${m?.subject})`);
  ok(!(await smtp.mails()).some(x => x.to.includes('huba@pelda.hu') && /Felkerültél/.test(x.subject)), 'a harmadik (még várólistás) nem kap ilyen levelet');
  const marta = await db.collection('registrations').findOne({ tournamentId: ev, username: 'masodik' });
  ok(['Aktív', 'Active'].includes(marta.status) && !!marta.promotedMailAt, 'előléptetve, a levél ideje elmentve');
  // létszámemelés: a harmadik is előlép
  const own = await token(owner, 'VaroTulaj', 'owner');
  const t = await db.collection('tournaments').findOne({ name: 'Teltházas verseny' });
  const edit = await post({ actionType: 'EDIT_TOURNAMENT', payload: { id: ev, name: t.name, date: t.date, category: t.category, store: t.store, max_players: 2 } }, own);
  ok(edit.status === 200, `a létszám 2-re nő (${edit.status} ${JSON.stringify(edit.data).slice(0, 80)})`);
  ok(!!(await mailTo('huba@pelda.hu', /Felkerültél/)), 'létszámemelésnél is levelet kap az előlépő');
  ok(!!(await db.collection('audit_logs').findOne({ action: 'VÁRÓLISTA', details: /Harmadik Huba/ })), 'az előléptetés naplózva');
} finally {
  await smtp.close(); await client.close(); summary();
}
