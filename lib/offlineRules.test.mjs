import test from 'node:test';
import assert from 'node:assert/strict';
import { isBuildAsset, isPublicAsset, isPublicData, isSavedPage } from './offlineRules.js';

const u = (path) => new URL(path, 'https://www.tavern.hu');

test('menthető oldalak: csak a nyilvánosak, paraméter nélkül', () => {
  for (const p of ['/', '/naptar', '/hirek', '/hirek/uj-bolt', '/galeria/album', '/liga', '/liga/nyar', '/elorendeles', '/esemeny/abc123', '/asztalfoglalas', '/aszf', '/pokemon/prerelease-debrecen']) assert.ok(isSavedPage(u(p)), p);
  for (const p of ['/admin', '/admin/prerelease', '/weblapteszt/admin', '/titkos-cim', '/leiratkozas', '/elorendeles/lemondas', '/pokemon/megerosites', '/jelentkezes/abc', '/teszt-posta', '/embed', '/elorendeles?fizetes=kesz', '/naptar?token=x', '/api/public-data']) assert.ok(!isSavedPage(u(p)), p);
});

test('adatok és fájlok', () => {
  assert.ok(isPublicData(u('/api/public-data?v=12')));
  for (const p of ['/api/admin-data', '/api/prerelease', '/api/live']) assert.ok(!isPublicData(u(p)), p);
  assert.ok(isBuildAsset(u('/_next/static/chunks/a.js')));
  assert.ok(isPublicAsset(u('/jatekok/pokemon.png'), 'image'));
  assert.ok(isPublicAsset(u('/_next/image?url=%2Fa.png&w=640'), 'image'));
  assert.ok(!isPublicAsset(u('/api/fb-kep?id=1'), 'image'));
  assert.ok(!isPublicAsset(u('/naptar'), 'document'));
});
