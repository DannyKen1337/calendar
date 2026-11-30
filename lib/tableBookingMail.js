// Asztalfoglalás: a döntésről (elfogadás, elutasítás, lemondás) szóló levél (2026-11-30, a felhasználó kérése: a levél
// szerkeszthető). Az alapszöveget a szervező az adminban átírhatja (components/TableBookingMailModal.jsx); az előnézetet
// és a kiküldött levelet ugyanaz a lib/arrivalMail.js arrivalMail() készíti (sima szöveg → bekezdések). Aláírás:
// lib/mailSignature.js. Függőség nélkül: a böngészőben és a szerveren is.
import { signatureText } from './mailSignature.js';
import { STORE_NAMES } from './permissions.js';

export const bookingDayLabel = (date) => new Date(`${date}T12:00:00`).toLocaleDateString('hu-HU', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' });

// decision: accept | reject | cancel; b: a foglalás; seats: elfogadásnál a helyek; signer: a küldő neve; base: a weboldal címe
export function defaultDecisionMail(decision, b, { seats, signer, base = '' } = {}) {
  const store = STORE_NAMES[b.store] || 'Tavern';
  const when = `${bookingDayLabel(b.date)}, ${b.from}–${b.to}`;
  const sig = signatureText(signer);
  const hi = `Kedves ${b.name}!`;
  const link = `${base}/asztalfoglalas?bolt=${encodeURIComponent(b.store)}`;
  if (decision === 'accept') {
    return {
      subject: 'Az asztalfoglalásodat elfogadtuk – Tavern',
      body: `${hi}\n\nAz asztalfoglalásodat elfogadtuk, szeretettel várunk:\n${store}, ${when}${seats ? ` (${seats} főre)` : ''}.\n\nHa mégsem tudtok jönni, kérlek, jelezd egy válaszlevélben.\n\n${sig}`,
    };
  }
  if (decision === 'reject') {
    return {
      subject: 'Az asztalfoglalásodat nem tudjuk teljesíteni – Tavern',
      body: `${hi}\n\nSajnos ezt az időpontot nem tudjuk vállalni:\n${store}, ${when}.\n\nVálassz egy másik időpontot, szívesen várunk: ${link}\n\n${sig}`,
    };
  }
  return {
    subject: 'Az asztalfoglalásod lemondásra került – Tavern',
    body: `${hi}\n\nSajnos az alábbi foglalásodat le kell mondanunk:\n${store}, ${when}.\n\nElnézést kérünk! Egy másik időpontra itt foglalhatsz: ${link}\n\n${sig}`,
  };
}
