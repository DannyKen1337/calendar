import test from 'node:test';
import assert from 'node:assert/strict';
import { changedAfterHandover, orderStep, shownOrders } from './preorderSteps.js';

const at = '2026-12-01T10:00:00Z';
const orders = [
  { id: 1, name: 'Kész Kata', handedOverAt: at, paidAt: at, phone: '+36 30 111 2222' },
  { id: 2, name: 'Fizető Feri', email: 'feri@pelda.hu' },
  { id: 3, name: 'Váró Vera', paidAt: at, phone: '06 20 999 8888' },
  { id: 4, name: 'Nem Fizetett', handedOverAt: at },
];

test('orderStep: a következő teendő', () => {
  assert.deepEqual(orders.map(orderStep), ['done', 'pay', 'hand', 'done']);
});

test('shownOrders: az átadottak alul, szűrés és keresés', () => {
  const ids = (o) => shownOrders(orders, o).map(x => x.id);
  assert.deepEqual(ids(), [2, 3, 1, 4]);
  assert.deepEqual(ids({ step: 'hand' }), [3]);
  assert.deepEqual(ids({ query: 'FERI' }), [2]);
  assert.deepEqual(ids({ query: '20 999' }), [3]);
  assert.deepEqual(ids({ query: 'doboz', productName: (o) => (o.id === 4 ? 'Nagy Doboz' : 'Más') }), [4]);
});

test('changedAfterHandover', () => {
  assert.equal(changedAfterHandover({ handedOverAt: at, updatedAt: '2026-12-02T10:00:00Z' }), true);
  assert.equal(changedAfterHandover({ handedOverAt: at, updatedAt: at }), false);
  assert.equal(changedAfterHandover({ updatedAt: at }), false);
});
