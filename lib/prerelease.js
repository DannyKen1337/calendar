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

// open: az oldal be van-e kapcsolva (kikapcsolva a látogató csak egy üzenetet lát, jelentkezni nem lehet)
export const PRERELEASE_DEFAULTS = { maxChoices: 2, onePerGroup: true, open: true };
export const MAX_CHOICES_LIMIT = 20;
// Megerősítés (2026-12-02, a felhasználó kérése): a jelentkezést az e-mailben lévő gombbal ennyi percen belül meg kell erősíteni,
// különben törlődik, és a hely felszabadul. Addig foglalt (a várólistán is), de a neve nem látszik.
export const CONFIRM_MINUTES = 15;
// Ár: egész forint, nem kötelező (csak tájékoztatás, fizetés a boltban)
export const PRICE_MAX = 1000000;
export const validPrice = (v) => Number.isInteger(v) && v >= 1 && v <= PRICE_MAX;
export const formatFt = (n) => `${String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0')}\u00a0Ft`;

// A mentett beállítás ellenőrzése (hibás érték helyett az alapérték)
export function prereleaseSettings(doc) {
  const n = Number(doc?.maxChoices);
  return {
    maxChoices: Number.isInteger(n) && n >= 0 && n <= MAX_CHOICES_LIMIT ? n : PRERELEASE_DEFAULTS.maxChoices,
    onePerGroup: typeof doc?.onePerGroup === 'boolean' ? doc.onePerGroup : PRERELEASE_DEFAULTS.onePerGroup,
    open: typeof doc?.open === 'boolean' ? doc.open : PRERELEASE_DEFAULTS.open,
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

// --- Több időpont felvétele egyszerre, csoportonként (2026-12-02, a felhasználó kérése; /admin/prerelease) ---
export const NEW_DATES_MAX = 30;
export const NEW_GROUP_MAX_LENGTH = 40;

// A következő csoport neve: az előző száma eggyel nagyobb („1. hétvége” → „2. hétvége”), a már foglalt neveket kihagyva
export function nextGroupName(previous, used = []) {
  let name = String(previous || '').trim();
  if (!/\d+/.test(name)) return '';
  do { name = name.replace(/\d+/, (n) => String(Number(n) + 1)); } while (used.includes(name));
  return name;
}
export const firstGroupName = (used = []) => (used.includes('1. hétvége') ? nextGroupName('1. hétvége', used) : '1. hétvége');

// Az űrlap ellenőrzése (a böngészőben és a szerveren is). groups: [{ name, dates: [{ date, time, store, max, price? }] }];
// stores: a város boltjai, amelyeket a felhasználó kezelhet; existing: a meglévő prerelease-ek (store, date); now: most
// („ÉÉÉÉ-HH-NNTÓÓ:PP”). Eredmény: { events, errors }, a hibák kulcsa: 'name', 'all', 'g<csoport>' vagy '<csoport>-<sor>'.
export function checkNewDates({ name, groups, stores, existing = [], now }) {
  const errors = {};
  const events = [];
  const title = String(name ?? '').trim().replace(/\s+/g, ' ');
  if (!title || title.length > 200) errors.name = 'Adj nevet az eseménynek.';
  const list = Array.isArray(groups) ? groups : [];
  const total = list.reduce((n, g) => n + (Array.isArray(g?.dates) ? g.dates.length : 0), 0);
  if (!total) errors.all = 'Adj meg legalább egy időpontot.';
  else if (total > NEW_DATES_MAX) return { events: [], errors: { all: `Egyszerre legfeljebb ${NEW_DATES_MAX} időpontot vehetsz fel.` } };
  const taken = new Set(existing.map(e => `${e.store || 'debrecen'}|${String(e.date).slice(0, 16)}`));
  const mine = new Set();
  const names = new Set();
  list.forEach((g, gi) => {
    const group = String(g?.name ?? '').trim().replace(/\s+/g, ' ');
    const dates = Array.isArray(g?.dates) ? g.dates : [];
    if (group.length > NEW_GROUP_MAX_LENGTH) errors[`g${gi}`] = `A csoport neve legfeljebb ${NEW_GROUP_MAX_LENGTH} karakter lehet.`;
    else if (group && names.has(group)) errors[`g${gi}`] = 'Van már ilyen nevű csoport fent. Adj neki másik nevet.';
    names.add(group);
    dates.forEach((d, di) => {
      const fail = (msg) => { errors[`${gi}-${di}`] = msg; };
      const day = String(d?.date ?? ''), time = String(d?.time ?? '');
      const check = /^\d{4}-\d{2}-\d{2}$/.test(day) ? new Date(`${day}T00:00:00Z`) : null;
      if (!check || isNaN(check) || check.toISOString().slice(0, 10) !== day) return fail('Add meg a dátumot.');
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return fail('Add meg a kezdés idejét.');
      const date = `${day}T${time}`;
      if (now && date < now) return fail('Ez az időpont már elmúlt.');
      if (!stores.includes(d?.store)) return fail('Válassz boltot.');
      if (!Number.isInteger(d?.max) || d.max < 1 || d.max > 500) return fail('A férőhely 1 és 500 között lehet.');
      if (d.price != null && !validPrice(d.price)) return fail('Az ár 1 és 1 000 000 Ft között lehet, vagy hagyd üresen.');
      const key = `${d.store}|${date}`;
      if (mine.has(key)) return fail('Ez az időpont kétszer szerepel.');
      if (taken.has(key)) return fail('Ebben a boltban erre az időpontra már van prerelease.');
      mine.add(key);
      events.push({ name: title, date, store: d.store, max_players: d.max, price: d.price ?? null, prereleaseGroup: group });
    });
  });
  return { events, errors };
}
