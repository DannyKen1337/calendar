// Pokémon prerelease jelentkezés (2026-12-01, a felhasználó kérése): a régi pokemon-debrecen.vercel.app helyett városonként
// saját oldal: www.tavern.hu/pokemon/prerelease-debrecen és …/prerelease-miskolc. Az időpontok a naptár „Prerelease” típusú
// Pokémon eseményei (isPokemonPrerelease), a város a boltból jön. Egy jelentkező egyszerre több időpontra is jelentkezhet, a
// szabályt városonként az admin állítja (/admin/prerelease, „Pokémon prerelease” jog): legfeljebb hány időpont (0 = korlátlan), és
// csoportonként (prereleaseGroup, pl. „1. hétvége”) legfeljebb egy-e. Közös a kliensen és a szerveren (nincs benne adatbázis).

export const PRERELEASE_CITIES = {
  debrecen: { name: 'Debrecen', stores: ['debrecen', 'jatekceh'] },
  miskolc: { name: 'Miskolc', stores: ['miskolc'] },
};
export const isCity = (c) => typeof c === 'string' && Object.hasOwn(PRERELEASE_CITIES, c);
export const cityOfStore = (store) => Object.keys(PRERELEASE_CITIES).find(c => PRERELEASE_CITIES[c].stores.includes(store || 'debrecen')) || 'debrecen';
export const cityPath = (city) => `/pokemon/prerelease-${city}`;
export const prereleasePath = (evt) => cityPath(cityOfStore(evt?.store));
// „prerelease-debrecen” → „debrecen”; ismeretlen cím: null
export const cityFromSlug = (slug) => { const c = /^prerelease-([a-z]+)$/.exec(String(slug || ''))?.[1]; return isCity(c) ? c : null; };

export const PRERELEASE_DEFAULTS = { maxChoices: 2, onePerGroup: true };
export const MAX_CHOICES_LIMIT = 20;

// A mentett beállítás ellenőrzése (hibás érték helyett az alapérték)
export function prereleaseSettings(doc) {
  const n = Number(doc?.maxChoices);
  return {
    maxChoices: Number.isInteger(n) && n >= 0 && n <= MAX_CHOICES_LIMIT ? n : PRERELEASE_DEFAULTS.maxChoices,
    onePerGroup: typeof doc?.onePerGroup === 'boolean' ? doc.onePerGroup : PRERELEASE_DEFAULTS.onePerGroup,
  };
}

// a csoport: az adatbázisban prereleaseGroup, a nyilvános oldal adataiban group (lib/prereleaseData.js)
export const groupOf = (evt) => String(evt?.group ?? evt?.prereleaseGroup ?? '').trim();

// Az időpontok csoportonként, a csoport legkorábbi időpontja szerint (a csoport nélküliek egy közös csoportban)
export function groupEvents(events) {
  const groups = new Map();
  for (const e of [...(events || [])].sort((a, b) => String(a.date).localeCompare(String(b.date)))) {
    const g = groupOf(e);
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g).push(e);
  }
  return [...groups].map(([group, items]) => ({ group, items }));
}

// A választás ellenőrzése. chosen: a most választott események; already: amire ez az e-mail cím már jelentkezett
// (a közelgő prerelease-ek közül). Hiba esetén { hu, en } szöveg, különben null.
export function choiceError(chosen, settings, already = []) {
  const { maxChoices, onePerGroup } = prereleaseSettings(settings);
  if (!chosen.length) return { hu: 'Válassz legalább egy időpontot.', en: 'Please pick at least one date.' };
  const all = [...already, ...chosen];
  if (maxChoices && all.length > maxChoices) {
    return already.length
      ? { hu: `Legfeljebb ${maxChoices} időpontra jelentkezhetsz, és ezzel az e-mail címmel már ${already.length} jelentkezésed van.`, en: `You can register for at most ${maxChoices} dates, and this email already has ${already.length}.` }
      : { hu: `Legfeljebb ${maxChoices} időpontot választhatsz.`, en: `You can pick at most ${maxChoices} dates.` };
  }
  if (onePerGroup) {
    const seen = new Map();
    for (const e of all) {
      const g = groupOf(e);
      if (!g) continue;
      if (seen.has(g)) {
        return { hu: `A(z) „${g}” csoportból csak egy időpontot választhatsz.`, en: `You can pick only one date from „${g}”.` };
      }
      seen.set(g, e);
    }
  }
  return null;
}

// Lemondó kód: 8 karakter, könnyen olvasható betűk és számok (nincs 0/O, 1/I); egy e-mail címhez egy kód tartozik
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function newPrereleaseCode(random = (n) => crypto.getRandomValues(new Uint8Array(n))) {
  return [...random(8)].map(b => CODE_CHARS[b % CODE_CHARS.length]).join('');
}
export const normalizeCode = (value) => String(value ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);

// Két nyelvű szöveg egy sorban: „magyar / English”
export const bi = (hu, en) => `${hu} / ${en}`;
