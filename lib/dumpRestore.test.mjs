// Mentés és visszatöltés (lib/dbDump.js, scripts/mentes-visszatoltes.mjs): az EJSON-mentés pontosan visszajön (típusokkal),
// a régi, sima JSON mentés dátumai és _id-i visszaalakulnak, a meglévő fiókok jelszava megmarad, és a mentésbe minden
// gyűjtemény bekerül (a kihagyottak kivételével).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { MongoMemoryServer } from 'mongodb-memory-server-core';
import { MongoClient, ObjectId } from 'mongodb';
import { buildDbDump, dumpToText } from './dbDump.js';
import { parseDump, restoreDump } from '../scripts/mentes-visszatoltes.mjs';

let mongod, client, src, dst;
before(async () => { mongod = await MongoMemoryServer.create(); client = await new MongoClient(mongod.getUri()).connect(); src = client.db('forras'); dst = client.db('cel'); });
after(async () => { await client.close(); await mongod.stop(); });

test('mentés → visszatöltés: minden gyűjtemény, a típusokkal; a jelszó a célban megmarad', async () => {
  const uid = new ObjectId();
  await src.collection('users').insertOne({ _id: uid, username: 'tulaj', password: 'hash-forras', role: 'owner', createdAt: new Date('2026-01-02T03:04:05Z') });
  await src.collection('tournaments').insertOne({ name: 'Verseny', date: '2026-12-01T18:00', createdAt: new Date('2026-11-30T10:00:00Z') });
  await src.collection('external_registration_events').insertOne({ at: new Date(), kind: 'join' });
  await src.collection('website_posts_live').insertOne({ title: 'Hír', published: true, date: new Date() });
  await src.collection('rate_limits').insertOne({ _id: 'login:x', at: new Date() });
  await src.collection('settings').insertOne({ _id: 'push_vapid', publicKey: 'pub', privateKey: 'titkos' });
  const dump = await buildDbDump(src);
  const text = dumpToText(dump);
  assert.ok(!text.includes('hash-forras'), 'a mentésben nincs jelszó');
  assert.ok(!text.includes('titkos'), 'a titkos kulcs kimarad');
  assert.ok(dump.collections.external_registration_events && dump.collections.website_posts_live, 'a további gyűjtemények is benne vannak');
  assert.ok(!dump.collections.rate_limits, 'a belépési számlálók kimaradnak');
  await dst.collection('users').insertOne({ _id: uid, username: 'tulaj', password: 'hash-cel', sessionVersion: 3 });
  const { counts, noPassword } = await restoreDump(dst, parseDump(text), { log: () => {} });
  assert.equal(counts.tournaments, 1); assert.equal(counts.external_registration_events, 1); assert.equal(noPassword, 0);
  const t = await dst.collection('tournaments').findOne({});
  assert.ok(t._id instanceof ObjectId); assert.ok(t.createdAt instanceof Date); assert.equal(t.date, '2026-12-01T18:00');
  const u = await dst.collection('users').findOne({ _id: uid });
  assert.equal(u.password, 'hash-cel'); assert.equal(u.sessionVersion, 3);
});

test('régi (sima JSON) mentés: a dátumok és a _id-k visszaalakulnak, a helyi idő szöveg marad', () => {
  const old = JSON.stringify({ exportDate: '2026-11-28T01:30:00.000Z', tournaments: [{ _id: '6650a1b2c3d4e5f6a7b8c9d0', date: '2026-12-01T18:00', createdAt: '2026-11-01T10:00:00.000Z' }] });
  const d = parseDump(old);
  assert.ok(d.tournaments[0]._id instanceof ObjectId);
  assert.ok(d.tournaments[0].createdAt instanceof Date);
  assert.equal(d.tournaments[0].date, '2026-12-01T18:00');
});
