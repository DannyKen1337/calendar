// Előrendelés lemondása a vásárló által (2026-12-01, a felhasználó kérése): a visszaigazoló levélben minden termékhez
// lemondó link (/elorendeles/lemondas?token=…). A link megnyitása még nem mond le semmit (a levelezők linkellenőrzői
// előre megnyithatják), csak a gomb (POST /api/preorders/cancel). Lemondáskor a sor törlődik (a darab felszabadul),
// a naplóba bekerül. Ami már ki van fizetve vagy át van adva, azt nem lehet itt lemondani (írjon a boltnak).
import { randomBytes } from 'node:crypto';

export const newPreorderToken = () => randomBytes(24).toString('base64url');
export const validToken = (t) => typeof t === 'string' && t.length >= 20 && t.length <= 100;
export const preorderCancelLink = (base, token) => `${base}/elorendeles/lemondas?token=${encodeURIComponent(token)}`;

// Miért nem mondható le (szövegesen), vagy null
export function cancelBlockReason(row) {
  if (row?.handedOverAt) return 'Ezt az előrendelést már átvetted, ezért itt nem mondható le.';
  if (row?.paidAt) return 'Ezt az előrendelést már kifizetted, ezért itt nem mondható le. Kérjük, írj nekünk, és elintézzük.';
  return null;
}
