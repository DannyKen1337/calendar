// A levélmellékletek (lib/mailAttachments.js) szélső esetei; a teljes út valódi IMAP-kapcsolattal: tests/e2e/levelek-melleklet.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { detectType, kindOf, pickAttachments, findSource, filesReady, saveMissing } from './mailAttachments.js';

const jpg = (n) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(n)]);

test('a fájl típusa a tartalmából jön, nem a levélből', () => {
  assert.equal(detectType(Buffer.from('%PDF-1.7 valami tartalom')), 'application/pdf');
  assert.equal(detectType(jpg(50)), 'image/jpeg');
  assert.equal(detectType(Buffer.from('\0\0\0\x18ftypheic\0\0\0\0', 'latin1')), 'image/heic');
  for (const bad of ['<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>', '<html><script>alert(1)</script>', '']) assert.equal(kindOf(detectType(Buffer.from(bad))), 'file');
});

test('a PDF-megjelenítő segédfájlja a telepített csomagé (scripts/pdf-fajlok.mjs)', () => {
  const read = (p) => readFileSync(new URL(p, import.meta.url));
  assert.ok(read('../public/pdf/pdf.worker.min.js').equals(read('../node_modules/pdfjs-dist/legacy/build/pdf.worker.min.mjs')));
});

test('mi számít mellékletnek, és mi a neve', () => {
  const out = pickAttachments({ attachments: [
    { content: jpg(50), size: 54, related: true }, // aláírás képe
    { content: jpg(20000), size: 20004, related: true }, // szövegbe illesztett fotó
    { content: Buffer.from('%PDF-1.7 valami tartalom'), filename: '../../a"b\r\nX: y.pdf', size: 24 },
    { content: Buffer.from('BEGIN:VCALENDAR valami'), size: 22, contentDisposition: 'attachment' },
  ] });
  assert.deepEqual(out.map(a => a.filename), ['kép-1.jpg', '.. .. a b X: y.pdf', 'melléklet-3']);
});

const client = (over) => ({ list: async () => [], getMailboxLock: async () => ({ release() {} }), search: async () => [], fetchOne: async () => null, mailbox: { uidValidity: 1n }, ...over });

test('„nincs meg” csak akkor, ha a postafiók végigkereste', async () => {
  assert.equal(await findSource(client(), { _id: '<a>', messageId: '<a>' }), null);
  await assert.rejects(findSource(client({ search: async () => false }), { _id: '<a>', messageId: '<a>' }), /keresést/);
  await assert.rejects(findSource(client({ list: async () => { throw new Error('megszakadt'); } }), { _id: '<a>', messageId: '<a>' }), /megszakadt/);
  assert.deepEqual(await findSource(client({ search: async () => [3], fetchOne: async () => ({ size: 60 * 1024 * 1024 }) }), { _id: '<a>', messageId: '<a>' }), { tooBig: true });
});

test('mikor kell a postafiókhoz fordulni', () => {
  const at = new Date();
  assert.equal(filesReady({ attachments: [{ filename: 'a' }] }, true), false, 'még nem nézte meg');
  assert.equal(filesReady({ filesAt: at, attachments: [{ filename: 'a', path: 'x' }] }, true), true);
  assert.equal(filesReady({ filesAt: at, attachments: [{ filename: 'a' }] }, true), false, 'tárhely nélkül olvasta, most már van');
  assert.equal(filesReady({ filesAt: at, filesMissing: true, attachments: [{ filename: 'a' }] }, true), false, 'megnyitáskor újra megkeresi');
});

test('egy hibás levél nem tartja fel a többit', async () => {
  const todo = [{ _id: '<rossz>', messageId: '<rossz>' }, { _id: '<jo>', messageId: '<jo>' }];
  const updates = [];
  const db = { collection: () => ({ find: () => ({ sort: () => ({ limit: () => ({ toArray: async () => todo }) }) }), updateOne: async (f, u) => { updates.push([f._id, u]); } }) };
  const source = Buffer.from('Subject: x\r\nMIME-Version: 1.0\r\nContent-Type: application/pdf; name="a.pdf"\r\nContent-Disposition: attachment; filename="a.pdf"\r\n\r\n%PDF-1.7 valami tartalom');
  const c = client({ search: async (q) => { if (q.header['message-id'] === '<rossz>') throw new Error('hibás levél'); return [1]; }, fetchOne: async () => ({ size: source.length, source }) });
  await assert.rejects(saveMissing(db, 'x', c, { save: async (name) => `levelek/${name}` }), /hibás levél/);
  assert.deepEqual(updates[0], ['<rossz>', { $inc: { filesFails: 1 } }]);
  assert.equal(updates[1][0], '<jo>');
  assert.match(updates[1][1].$set.attachments[0].path, /^levelek\/[0-9a-f]{40}\/0$/);
});
