// Telefonos riasztás a tulajdonosnak rendszerhibánál (lib/ownerAlert.js): csak a tulajdonosnak, forrásonként 6 óránként
// legfeljebb egyszer, a CSP-jelentésekre nem; az időzített feladat hibájánál „Nem futott le”.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { MongoMemoryServer } from 'mongodb-memory-server-core';
import { MongoClient } from 'mongodb';
import { alertOwner } from './ownerAlert.js';

let mongod, client, db;
before(async () => { mongod = await MongoMemoryServer.create(); client = await new MongoClient(mongod.getUri()).connect(); db = client.db('t'); });
after(async () => { await client.close(); await mongod.stop(); });

test('riasztás a tulajdonos eszközére, ritkítva', async () => {
  const owner = String((await db.collection('users').insertOne({ username: 'admin.DannyKen', role: 'owner' })).insertedId);
  const org = String((await db.collection('users').insertOne({ username: 'szervezo', role: 'admin' })).insertedId);
  for (const id of [owner, org]) await db.collection('push_subscriptions').insertOne({ _id: `https://fcm.googleapis.com/x/${id}`, userId: id, endpoint: `https://fcm.googleapis.com/x/${id}`, keys: { p256dh: 'x', auth: 'y' } });
  const pushes = [];
  const send = async (sub, body) => { pushes.push({ to: sub.endpoint, body: JSON.parse(body) }); return {}; };
  await alertOwner(db, 'preorder mail', new Error('E-mail küldés sikertelen (535)'), { send });
  assert.equal(pushes.length, 1, 'egy riasztás');
  assert.match(pushes[0].to, new RegExp(owner), 'csak a tulajdonosnak');
  assert.equal(pushes[0].body.title, 'Rendszerhiba: preorder mail');
  assert.match(pushes[0].body.body, /535/);
  assert.equal(pushes[0].body.url, '/admin/rendszer');
  await alertOwner(db, 'preorder mail', new Error('megint'), { send });
  assert.equal(pushes.length, 1, '6 órán belül ugyanarról nem szól újra');
  await alertOwner(db, 'cron:backup', new Error('A mentés nem sikerült'), { send });
  assert.equal(pushes.at(-1).body.title, 'Nem futott le: backup', 'más forrásról igen');
  await alertOwner(db, 'csp', new Error('script-src'), { send });
  assert.equal(pushes.length, 2, 'a CSP-jelentésekről nem');
});
