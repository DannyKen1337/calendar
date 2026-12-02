import { test } from 'node:test';
import assert from 'node:assert/strict';
import { prereleaseSettings, choiceError, groupEvents, newPrereleaseCode, normalizeCode, cityFromSlug, prereleasePath } from './prerelease.js';

const ev = (id, date, group = '') => ({ id, date, prereleaseGroup: group });

test('beállítás: hibás értéknél az alapérték (2 időpont, csoportonként egy)', () => {
  assert.deepEqual(prereleaseSettings(null), { maxChoices: 2, onePerGroup: true });
  assert.deepEqual(prereleaseSettings({ maxChoices: 0, onePerGroup: false }), { maxChoices: 0, onePerGroup: false });
  assert.deepEqual(prereleaseSettings({ maxChoices: -1, onePerGroup: 'igen' }), { maxChoices: 2, onePerGroup: true });
});

test('választás: legfeljebb N időpont, a már meglévő jelentkezésekkel együtt', () => {
  const s = { maxChoices: 2, onePerGroup: false };
  assert.equal(choiceError([ev('a', '2027-05-09T10:00'), ev('b', '2027-05-10T10:00')], s), null);
  assert.match(choiceError([ev('a', '1'), ev('b', '2'), ev('c', '3')], s).hu, /Legfeljebb 2/);
  assert.match(choiceError([ev('b', '2'), ev('c', '3')], s, [ev('a', '1')]).hu, /már 1 jelentkezésed/);
  assert.equal(choiceError([ev('a', '1'), ev('b', '2'), ev('c', '3')], { maxChoices: 0, onePerGroup: false }), null, '0 = korlátlan');
  assert.match(choiceError([], s).en, /at least one/);
});

test('választás: csoportonként egy (bekapcsolva), a csoport nélküliekre nem vonatkozik', () => {
  const s = { maxChoices: 0, onePerGroup: true };
  assert.match(choiceError([ev('a', '1', '1. hétvége'), ev('b', '2', '1. hétvége')], s).hu, /„1\. hétvége” csoportból csak egy/);
  assert.equal(choiceError([ev('a', '1', '1. hétvége'), ev('b', '2', '2. hétvége'), ev('c', '3'), ev('d', '4')], s), null);
  assert.match(choiceError([ev('b', '2', 'X')], s, [ev('a', '1', 'X')]).hu, /csak egy/, 'a meglévővel együtt is');
  assert.equal(choiceError([ev('a', '1', 'X'), ev('b', '2', 'X')], { maxChoices: 0, onePerGroup: false }), null, 'kikapcsolva');
});

test('csoportok a legkorábbi időpont szerint; lemondó kód', () => {
  const g = groupEvents([ev('c', '2027-05-16T10:00', 'A'), ev('b', '2027-05-10T10:00', 'B'), ev('a', '2027-05-09T10:00', 'A')]);
  assert.deepEqual(g.map(x => [x.group, x.items.map(i => i.id).join('')]), [['A', 'ac'], ['B', 'b']]);
  const code = newPrereleaseCode();
  assert.match(code, /^[A-HJ-NP-Z2-9]{8}$/);
  assert.equal(normalizeCode(' ab-cd 12 '), 'ABCD12');
});

test('a nyilvános adat „group” mezőjét is csoportnak veszi', () => {
  const a = { id: 'a', date: '1', group: 'X' }, b = { id: 'b', date: '2', group: 'X' };
  assert.match(choiceError([a, b], { maxChoices: 0, onePerGroup: true }).hu, /csak egy/);
  assert.deepEqual(groupEvents([a, b]).map(g => g.group), ['X']);
});

test('városok: a bolt dönti el, melyik oldalon van; ismeretlen cím: nincs', () => {
  assert.equal(prereleasePath({ store: 'jatekceh' }), '/pokemon/prerelease-debrecen');
  assert.equal(prereleasePath({}), '/pokemon/prerelease-debrecen');
  assert.equal(prereleasePath({ store: 'miskolc' }), '/pokemon/prerelease-miskolc');
  assert.equal(cityFromSlug('prerelease-miskolc'), 'miskolc');
  for (const bad of ['prerelease-budapest', 'prerelease', 'prerelease-constructor', '', null]) assert.equal(cityFromSlug(bad), null);
});
