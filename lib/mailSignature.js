// A levelek aláírása (2026-11-30, a felhasználó kérése: „mindenhol ez legyen”):
//   Üdv:
//   <a küldő neve (teljes név, ha meg van adva)>
//   Tavern
// Minden olyan levélben, amit valaki a saját nevében küld (válasz a beérkezett levélre, üzenet a jelentkezőnek /
// előrendelőnek, levél a szervezőknek, „Megérkezett” értesítő, asztalfoglalás visszajelzése). Név nélkül: „Üdv:\nTavern”.
// Függőség nélkül: a böngészőben (előnézet) és a szerveren is.
export function signatureText(name) {
  const n = String(name || '').trim();
  return n ? `Üdv:\n${n}\nTavern` : 'Üdv:\nTavern';
}
