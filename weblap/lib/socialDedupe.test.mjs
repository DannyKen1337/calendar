import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dedupeSharedPosts } from './socialDedupe.js';

const P = (store, id, text, date, parentId = null) => ({ store, id, text, date, parentId });
const ids = (list) => list.map(p => p.id);

test('a másik bolt posztjának megosztása kimarad, az eredeti marad (az azonosító vége szerint)', () => {
  const orig = P('debrecen', '902_111', 'Az Alabasta starter deck páros kijövetele előtt', '2026-11-27T09:10');
  const share = P('miskolc', '120_222', 'Az Alabasta starter deck páros kijövetele előtt', '2026-11-27T14:05', '2894_111');
  const shareOwnText = P('miskolc', '120_333', 'Jó hír Idézők! Előrendelhető', '2026-11-27T06:50', '2894_444');
  const orig2 = P('debrecen', '902_444', 'Hamarosan megérkezik a Tavern polcaira', '2026-11-26T23:17');
  assert.deepEqual(ids(dedupeSharedPosts([share, orig, shareOwnText, orig2])), ['902_111', '902_444']);
});

test('ha az eredeti nincs a listában, a megosztás megmarad', () => {
  assert.deepEqual(ids(dedupeSharedPosts([P('miskolc', '120_1', 'Valami régi megosztott poszt szövege', '2026-11-20', '28_999')])), ['120_1']);
});

test('a saját poszt megosztása új szöveggel megmarad', () => {
  const old = P('debrecen', '902_10', 'POKÉMON 30TH CELEBRATION UPC', '2026-11-23');
  const self = P('debrecen', '902_20', 'A mai nappal elkezdődtek a Black Friday akciók', '2026-11-27', '3017_10');
  assert.deepEqual(ids(dedupeSharedPosts([self, old])), ['902_20', '902_10']);
});

test('ugyanaz a szöveg két boltnál megosztás nélkül: a korábbi marad; rövid vagy üres szövegnél nincs párosítás', () => {
  const a = P('debrecen', 'd_1', 'Ne feledjétek... BLACK FRIDAY A TAVERNBEN! https://x.hu/a', '2026-11-27T22:00');
  const b = P('miskolc', 'm_1', 'ne feledjétek – Black Friday a Tavernben!! https://x.hu/b', '2026-11-27T22:08');
  const e1 = P('debrecen', 'd_2', '', '2026-11-28'), e2 = P('miskolc', 'm_2', '', '2026-11-28');
  const s1 = P('debrecen', 'd_3', 'Nyitva!', '2026-11-28'), s2 = P('miskolc', 'm_3', 'Nyitva!', '2026-11-28');
  assert.deepEqual(ids(dedupeSharedPosts([b, a, e1, e2, s1, s2])), ['d_1', 'd_2', 'm_2', 'd_3', 'm_3']);
});
