import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parsePinDays, pinUntil, isPinActive, pinLabel, DEFAULT_PIN_DAYS } from './pinDuration.js';

const now = new Date('2026-11-29T10:00:00Z');

test('csak a felsorolt időtartamok, különben az alapérték (1 hét)', () => {
  assert.equal(parsePinDays('3'), 3);
  assert.equal(parsePinDays('0'), 0);
  assert.equal(parsePinDays('5'), DEFAULT_PIN_DAYS);
  assert.equal(parsePinDays(''), DEFAULT_PIN_DAYS);
  assert.equal(parsePinDays(null), DEFAULT_PIN_DAYS);
  assert.equal(parsePinDays('-1'), DEFAULT_PIN_DAYS);
});

test('a lejárat a megadott nap múlva; 0: nincs lejárat', () => {
  assert.equal(pinUntil(1, now).toISOString(), '2026-11-30T10:00:00.000Z');
  assert.equal(pinUntil(0, now), null);
});

test('a kiemelés a lejáratig él, utána nem', () => {
  assert.equal(isPinActive({ pinned: true, pinnedUntil: new Date('2026-11-29T11:00:00Z') }, now), true);
  assert.equal(isPinActive({ pinned: true, pinnedUntil: new Date('2026-11-29T09:00:00Z') }, now), false);
  assert.equal(isPinActive({ pinned: true, pinnedUntil: null }, now), true);
  assert.equal(isPinActive({ pinned: true }, now), true);
  assert.equal(isPinActive({ pinned: false, pinnedUntil: new Date('2027-01-01') }, now), false);
  assert.equal(isPinActive({ pinned: true, pinnedUntil: 'hibás' }, now), false);
});

test('felirat budapesti idővel', () => {
  assert.equal(pinLabel(new Date('2026-12-05T13:30:00Z')), 'dec. 5. 14:30-ig');
  assert.equal(pinLabel(null), 'amíg le nem veszed');
});
