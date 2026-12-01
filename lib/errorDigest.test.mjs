// Napi hibaösszesítő (lib/errorDigest.js): csak akkor megy levél, ha az előző óta új hiba jött; forrásonként csoportosítva;
// a második futás csak az újakat nézi.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { MongoMemoryServer } from 'mongodb-memory-server-core';
import { MongoClient } from 'mongodb';
import { runErrorDigest, digestMail } from './errorDigest.js';

let mongod, client, db;
before(async () => { mongod = await MongoMemoryServer.create(); client = await new MongoClient(mongod.getUri()).connect(); db = client.db('t'); });
after(async () => { await client.close(); await mongod.stop(); });

test('hiba nélkül nincs levél; új hibáknál csoportosított levél; utána csak az újak', async () => {
  const sent = [];
  const send = async (m) => { sent.push(m); };
  const t0 = new Date('2026-11-30T06:00:00Z');
  assert.deepEqual(await runErrorDigest(db, { send, to: 'tulaj@pelda.hu', now: t0 }), { sent: false, total: 0 });
  assert.equal(sent.length, 0);
  await db.collection('system_errors').insertMany([
    { source: 'postafiók olvasása', message: 'Socket timeout', at: new Date('2026-11-30T08:00:00Z') },
    { source: 'postafiók olvasása', message: 'Socket timeout', at: new Date('2026-11-30T09:00:00Z') },
    { source: 'preorder mail', message: 'E-mail küldés sikertelen (535)', at: new Date('2026-11-30T10:00:00Z') },
  ]);
  const r = await runErrorDigest(db, { send, to: 'tulaj@pelda.hu', link: 'https://www.tavern.hu/kapu', now: new Date('2026-12-01T06:00:00Z') });
  assert.equal(r.sent, true); assert.equal(r.total, 3); assert.equal(r.groups, 2);
  assert.equal(sent[0].to, 'tulaj@pelda.hu');
  assert.match(sent[0].subject, /3 új szerverhiba/);
  assert.match(sent[0].text, /postafiók olvasása – 2 db/);
  assert.match(sent[0].text, /535/);
  assert.match(sent[0].html, /https:\/\/www\.tavern\.hu\/kapu/);
  // a következő napon nincs új hiba: nincs levél
  assert.equal((await runErrorDigest(db, { send, to: 'tulaj@pelda.hu', now: new Date('2026-12-02T06:00:00Z') })).sent, false);
  assert.equal(sent.length, 1);
});

test('a levél HTML-je escape-elt (a hibaüzenetben lévő HTML nem fut le)', () => {
  const m = digestMail([{ _id: '<b>x</b>', count: 1, first: new Date(), last: new Date(), example: '<script>alert(1)</script>' }], { since: new Date(), link: '' });
  assert.ok(!m.html.includes('<script>'));
  assert.match(m.html, /&lt;script&gt;/);
});

test('Facebook-hozzáférés: a lejárat előtt 56 nappal szól, hetente egyszer, hiba nélkül is', async () => {
  const d2 = client.db('emlek');
  const sent = [];
  const send = async (m) => { sent.push(m); };
  const run = (iso) => runErrorDigest(d2, { send, to: 'tulaj@pelda.hu', now: new Date(iso) });
  assert.equal((await run('2026-12-20T06:00:00Z')).sent, false, 'decemberben még nem');
  const r = await run('2027-01-02T06:00:00Z');
  assert.equal(r.sent, true); assert.equal(r.reminders, 1);
  assert.match(sent[0].subject, /emlékeztető/); assert.match(sent[0].text, /Facebook-posztok .* nap múlva lejár/);
  assert.equal((await run('2027-01-05T06:00:00Z')).sent, false, 'egy héten belül nem ismétli');
  assert.equal((await run('2027-01-09T06:00:00Z')).sent, true, 'egy hét múlva újra');
  assert.match(sent.at(-1).text, /nap múlva lejár/);
  await run('2027-03-01T06:00:00Z');
  assert.match(sent.at(-1).text, /hozzáférése lejárt/, 'lejárat után: lejárt');
});
