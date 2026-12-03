// A weboldal a naptár alkalmazásán belül fut. 2026-11-27 óta (a felhasználó kérése) a nyilvános oldalai a gyökérben
// vannak (app/(weblap): /, /hirek, /galeria), a naptár a /naptar címen. A szerkesztőfelület, az előnézet és a weboldal
// képei maradtak a /weblapteszt alatt (app/(weblap)/weblapteszt/admin, /elonezet; public/weblapteszt/…), hogy a rejtett
// admin és a biztonsági szabályok (lib/adminGate.js, lib/csp.js) ne változzanak. Minden belső hivatkozás (next/link,
// <a>, <img>, redirect, revalidatePath) ezzel kapja meg a helyes elejét.
export const BASE_PATH = '/weblapteszt';
const UNDER_BASE = /^\/(admin|elonezet|brand|images|photos|rajz)(\/|\?|#|$)/;

// A mentett tartalom a PNG címét őrzi; a mellette lévő WebP ugyanaz a kép töredék méretben (scripts/weblap-webp.mjs)
export const WEBP_IMAGES = [
  '/brand/tavern-ceger.png',
  '/photos/bolt-asztalok.png',
  '/photos/csapat.png',
  '/photos/jatekceh-logo-mono.png',
  '/photos/jatekceh-logo.png',
  '/photos/jatekceh_logo.png',
  '/photos/klub-asztal.png',
  '/photos/nexus-night-plakat.png',
  '/photos/pakli-bontas.png',
  '/photos/pokemon-30.png',
  '/photos/verseny.png',
];

export const withBase = (original) => {
  const path = WEBP_IMAGES.includes(original) ? original.replace(/\.png$/, '.webp') : original;
  if (!path.startsWith('/')) return path;
  return UNDER_BASE.test(path) ? `${BASE_PATH}${path}` : path;
};

// A naptár oldalai (a weboldal ezeket a naptárablakban nyitja meg)
export const CALENDAR_PATHS = /^\/(naptar|embed|esemeny|jelentkezes|elorendeles|asztalfoglalas|liga)(\/|\?|#|$)/;
