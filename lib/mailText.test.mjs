// A HTML-levelek sima szöveges változata (lib/mailText.js)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { htmlToText } from './mailText.js';
import { preorderMail } from './preorderMail.js';

test('az előrendelés visszaigazolása szövegként: megszólítás, termék, nincs HTML', () => {
  const m = preorderMail({ name: 'Albi Marcell', items: [{ name: 'Gift of the Rift', category: 'Riftbound', stores: 'Tavern Debrecen', quantity: 1 }] });
  const t = htmlToText(m.html);
  assert.match(t, /Kedves Albi Marcell!/);
  assert.match(t, /- Gift of the Rift \(Riftbound, átvétel: Tavern Debrecen\) – 1 db/);
  assert.ok(!/[<>]/.test(t), 'nincs benne HTML-jel');
  assert.ok(!/\n{3,}/.test(t));
});

test('linkek, sortörések, HTML-jelek', () => {
  assert.equal(htmlToText('<p>Szia &amp; helló!<br>Új sor</p><p><a href="https://www.tavern.hu/naptar">Naptár</a></p>'), 'Szia & helló!\nÚj sor\n\nNaptár (https://www.tavern.hu/naptar)');
  assert.equal(htmlToText('<style>p{color:red}</style><p>Csak ez</p>'), 'Csak ez');
  assert.equal(htmlToText('<p>&lt;script&gt;</p>'), '<script>');
});
