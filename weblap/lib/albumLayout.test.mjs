import test from 'node:test';
import assert from 'node:assert/strict';
import { albumBands, signLines } from './albumLayout.js';

test('albumBands: minden kép pontosan egyszer, sorrendben', () => {
  for (let n = 0; n <= 10; n++) {
    const seen = albumBands(n).flatMap(b => Array.from({ length: b.size }, (_, i) => b.from + i));
    assert.deepEqual(seen, Array.from({ length: n }, (_, i) => i), `${n} kép`);
  }
  assert.deepEqual(albumBands(10).map(b => [b.kind, b.size]), [['lead', 3], ['fan', 5], ['close', 2]]);
});

test('signLines: rövid név egy sor, hosszú név kiegyensúlyozva', () => {
  assert.deepEqual(signLines('Pokeween', 2), { breaks: [], lines: 1, chars: 8 });
  const long = signLines('Alolan Gym Trials Pokémon liga', 2);
  assert.equal(long.lines, 2);
  assert.ok(long.chars <= 17);
  assert.equal(signLines('Alolan Gym Trials Pokémon liga', 3).lines, 3);
  assert.equal(signLines('', 2).chars, 0);
  assert.equal(signLines('Egybeírthosszúeseménynév', 3).lines, 1);
});
