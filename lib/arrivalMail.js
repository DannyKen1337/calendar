// „Megérkezett” értesítő az előrendelőknek: a szervező az adminban szerkesztheti a tárgyat és a szöveget (sima szöveg,
// nem HTML), a {név} és a {darab} helyére vásárlónként a saját neve és darabszáma kerül. Ugyanez a függvény készíti
// a böngészőben az előnézetet és a szerveren a kiküldött levelet, így az előnézet pontosan az, ami kimegy.
import { escapeHtml, mailLayout } from './mailLayout.js';
import { signatureText } from './mailSignature.js';

export const ARRIVAL_SUBJECT_MAX = 200;
export const ARRIVAL_BODY_MAX = 5000;
export const ARRIVAL_PLACEHOLDERS = ['{név}', '{darab}', '{bolt}'];
// Naponta (24 óra alatt) legfeljebb ennyi értesítő mehet ki összesen: a Gmail napi küldési korlátja (kb. 500) ne fogyjon
// el, különben egy napig a rendszer többi levele (visszaigazolások, jelentkezések) sem menne ki. A maradék másnap
// folytatható (aki megkapta, alapból nem kapja újra).
export const ARRIVAL_DAILY_MAX = 300;

export const defaultArrivalSubject = (productName) => `Megérkezett: ${productName}`;
// stores: hol vehető át (pl. "Tavern Debrecen"); üresen általános szöveg; signer: a küldő neve (aláírás: lib/mailSignature.js).
// perPerson: a terméket több boltban is át lehet venni, ezért a vásárló saját átvételi helye kerül a levélbe ({bolt}).
export const defaultArrivalBody = (productName, stores = '', signer = '', perPerson = false) => `Kedves {név}!

Örömmel jelezzük, hogy megérkezett az előrendelt terméked: ${productName} ({darab} db).
${perPerson ? 'Nyitvatartási időben átveheted itt: {bolt}.' : stores ? `Nyitvatartási időben átveheted itt: ${stores}.` : 'A boltban nyitvatartási időben átveheted.'}

Köszönjük, hogy nálunk rendeltél!

${signatureText(signer)}`;

// {bolt}: a vásárló által választott átvételi hely (store), a régi (választás előtti) soroknál a termék boltjai
const fill = (text, { name, quantity, store }) => String(text).replace(/\{név\}/g, name || '').replace(/\{darab\}/g, String(quantity ?? '')).replace(/\{bolt\}/g, store || 'bármelyik boltunkban');

// A beküldött tárgy és szöveg ellenőrzése. { subject, body } vagy { error }
export function sanitizeArrival(input) {
  const subject = String(input?.subject ?? '').trim().replace(/\s+/g, ' ');
  const body = String(input?.body ?? '').replace(/\r\n?/g, '\n').trim();
  if (!subject) return { error: 'Add meg a levél tárgyát.' };
  if (subject.length > ARRIVAL_SUBJECT_MAX) return { error: `A tárgy legfeljebb ${ARRIVAL_SUBJECT_MAX} karakter lehet.` };
  if (!body) return { error: 'A levél szövege nem lehet üres.' };
  if (body.length > ARRIVAL_BODY_MAX) return { error: `A levél legfeljebb ${ARRIVAL_BODY_MAX} karakter lehet.` };
  return { subject, body };
}

// Egy vásárló levele: { subject, html, text }
export function arrivalMail({ subject, body }, recipient) {
  const s = fill(subject, recipient).trim();
  const t = fill(body, recipient).trim();
  const paragraphs = t.split(/\n{2,}/).map(p => `<p style="margin:0 0 14px;line-height:1.55">${escapeHtml(p).replace(/\n/g, '<br>')}</p>`).join('');
  return { subject: s, html: mailLayout(s, paragraphs), text: t };
}

// A vásárló átvételi helye a levélhez (szövegesen): a választott bolt, ennek hiányában a termék boltjai
export const recipientStore = (order, productStoresText = '', label = (id) => id) => (order?.pickupStore ? label(order.pickupStore) : productStoresText || '');

// Kik kapják meg: e-mail címmel rendelkezők; skipHanded: akiknek már átadták, kimarad; skipNotified: aki már kapott értesítést, kimarad;
// store: csak azok, akik ezt a boltot választották átvételre (2026-12-01: ha a termék előbb csak az egyik boltba érkezik meg)
export const arrivalRecipients = (orders, { skipHanded = true, skipNotified = true, store = '' } = {}) => (orders || [])
  .filter(o => (o.email || o.hasEmail) && !(skipHanded && o.handedOverAt) && !(skipNotified && o.arrivalMailAt) && (!store || o.pickupStore === store));
