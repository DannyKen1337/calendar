// Telefonos értesítés a szervezőknek (lib/staffPush.js): csak a feliratkozott, jogosult (a foglalásnál a bolthoz is
// jogosult), nem felfüggesztett fiókok kapják; a tulajdonos mindig. A postafiók-szinkron csak új (nem szál-válasz)
// levélnél szól (lib/mailboxSync.js notify).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { existsSync, statSync } from 'node:fs';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { MongoMemoryServer } from 'mongodb-memory-server-core';
import { MongoClient, ObjectId } from 'mongodb';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
registerHooks({
  resolve(spec, ctx, next) {
    if (spec.startsWith('@/')) {
      const base = ROOT + spec.slice(2);
      const file = ['', '.js', '.jsx'].map(e => base + e).find(f => existsSync(f) && statSync(f).isFile()) || `${base}.js`;
      return next(pathToFileURL(file).href, ctx);
    }
    return next(spec, ctx);
  },
});

let mongod, client, db, staffToNotify;
before(async () => {
  process.env.MONGODB_URI = 'mongodb://127.0.0.1:1/x'; // a lib/mongodb.js betöltéséhez (a teszt a saját db-jét adja át)
  mongod = await MongoMemoryServer.create(); client = await new MongoClient(mongod.getUri()).connect(); db = client.db('t');
  ({ staffToNotify } = await import('./staffPush.js'));
});
after(async () => { await client.close(); await mongod.stop(); });

test('ki kap értesítést: jog, bolt, feliratkozás, felfüggesztés', async () => {
  const g = (await db.collection('user_groups').insertOne({ name: 'Miskolci foglalások', features: ['tableBookings'], allowedStores: ['miskolc'] })).insertedId;
  const mk = async (u) => String((await db.collection('users').insertOne(u)).insertedId);
  const owner = await mk({ username: 'tulaj', role: 'owner' });
  const miskolc = await mk({ username: 'miskolci', role: 'admin', accessMode: 'groups', groupIds: [String(g)] });
  const debreceni = await mk({ username: 'debreceni', role: 'admin', features: ['tableBookings'], allowedStores: ['debrecen'] });
  const levelezo = await mk({ username: 'levelezo', role: 'admin', features: ['mailbox'] });
  const tiltott = await mk({ username: 'tiltott', role: 'admin', features: ['mailbox', 'tableBookings'], disabled: true });
  const nemFeliratkozott = await mk({ username: 'nincs', role: 'admin', features: ['mailbox'] });
  for (const id of [owner, miskolc, debreceni, levelezo, tiltott]) await db.collection('push_subscriptions').insertOne({ _id: `https://fcm.googleapis.com/x/${id}`, userId: id });
  const set = async (q) => new Set(await staffToNotify(db, q));
  const mis = await set({ feature: 'tableBookings', store: 'miskolc' });
  assert.deepEqual([...mis].sort(), [owner, miskolc].sort(), 'miskolci foglalás: a tulajdonos és a miskolci kezelő');
  const deb = await set({ feature: 'tableBookings', store: 'debrecen' });
  assert.deepEqual([...deb].sort(), [owner, debreceni].sort(), 'debreceni foglalás: a tulajdonos és a debreceni kezelő');
  const mail = await set({ feature: 'mailbox' });
  assert.deepEqual([...mail].sort(), [owner, levelezo].sort(), 'új levél: a tulajdonos és a levelezési joggal rendelkező (a felfüggesztett és a fel nem iratkozott nem)');
  assert.ok(!mail.has(nemFeliratkozott) && !mail.has(tiltott));
});
