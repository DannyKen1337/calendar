import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isAllowedImageUrl, viaImageProxy } from './socialImage.js';

test('csak a Meta képszerverei, https-en', () => {
  for (const ok of [
    'https://scontent-vie1-1.xx.fbcdn.net/v/t39.30808-6/kep.jpg?oh=1&oe=2',
    'https://scontent.fbud2-1.fna.fbcdn.net/v/t1.6435-9/kep.png',
    'https://platform-lookaside.fbsbx.com/platform/profilepic/?asid=1&height=96',
    'https://scontent.cdninstagram.com/v/t51.2885-15/kep.webp',
  ]) assert.equal(isAllowedImageUrl(ok), true, ok);
  for (const bad of [
    'http://scontent.xx.fbcdn.net/kep.jpg', // nem https
    'https://evil.com/kep.jpg',
    'https://fbcdn.net.evil.com/kep.jpg', // megtévesztő domain
    'https://evilfbcdn.net/kep.jpg', // nem aldomain
    'https://user:pass@scontent.xx.fbcdn.net/kep.jpg',
    'https://scontent.xx.fbcdn.net:8443/kep.jpg',
    'https://127.0.0.1/kep.jpg',
    'file:///etc/passwd',
    'data:image/png;base64,AAAA',
    '', null, 'nem url',
  ]) assert.equal(isAllowedImageUrl(bad), false, String(bad));
});

test('a Meta képe a továbbítón át, a többi változatlanul', () => {
  const fb = 'https://scontent.xx.fbcdn.net/v/kep.jpg?a=1&b=2';
  assert.equal(viaImageProxy(fb), `/api/fb-kep?u=${encodeURIComponent(fb)}`);
  assert.equal(viaImageProxy('data:image/svg+xml;utf8,<svg/>'), 'data:image/svg+xml;utf8,<svg/>');
  assert.equal(viaImageProxy(null), null);
});
