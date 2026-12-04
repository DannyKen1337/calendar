import test from 'node:test';
import assert from 'node:assert/strict';
import { albumBands, signLines, signWords, SIGN_TALL, SIGN_WIDE } from './albumLayout.js';

test('albumBands: minden kép pontosan egyszer, sorrendben', () => {
  for (let n = 0; n <= 10; n++) {
    const seen = albumBands(n).flatMap(b => Array.from({ length: b.size }, (_, i) => b.from + i));
    assert.deepEqual(seen, Array.from({ length: n }, (_, i) => i), `${n} kép`);
  }
  assert.deepEqual(albumBands(10).map(b => [b.kind, b.size]), [['lead', 3], ['fan', 5], ['close', 2]]);
});

test('signLines: a sorokat a legnagyobb betűhöz választja', () => {
  assert.deepEqual(signLines('Pokeween', SIGN_WIDE), { breaks: [], lines: 1, chars: 8 });
  assert.equal(signLines('Alolan Gym Trials Pokémon liga', SIGN_WIDE).lines, 2);
  const long = 'Alolan Gym Trials – Pokémon TCG bajnokság és közösségi nap';
  assert.equal(signLines(long, SIGN_WIDE).lines, 3);
  assert.ok(signLines(long, SIGN_TALL).lines >= 3 && signLines(long, SIGN_TALL).chars <= 22);
  assert.deepEqual(signLines('', SIGN_WIDE), { breaks: [], lines: 1, chars: 0 });
  assert.equal(signLines('Egybeírthosszúeseménynév', SIGN_TALL).lines, 1);
});

test('signLines: a törések után minden sor elfér, semmi nem vész el', () => {
  for (const title of ['A', 'Riftbound Nexus Night', 'Magic: The Gathering Commander est a Tavernben', 'One Piece Card Game regionális selejtező 2026 ősz', 'A b c d e f g h i j k l m n o p q r s t u v w x y z']) {
    for (const box of [SIGN_WIDE, SIGN_TALL]) {
      const r = signLines(title, box), w = signWords(title), edges = [0, ...r.breaks, w.length];
      const rows = edges.slice(1).map((e, i) => w.slice(edges[i], e).join(' '));
      assert.equal(rows.join(' '), title);
      assert.ok(rows.length === r.lines && r.lines <= box.lines && Math.max(...rows.map(x => x.length)) === r.chars, title);
    }
  }
});

test('signWords: a gondolatjel nem kezd sort', () => {
  assert.deepEqual(signWords('Alolan Gym Trials – Pokémon'), ['Alolan', 'Gym', 'Trials\u00a0–', 'Pokémon']);
});
