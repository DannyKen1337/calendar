// Az album képeinek elrendezése. 10 képre tervezve: egy nagy és két kisebb, utána öt lap legyezőben, végül a záró páros.
// Kevesebb képnél a sávok rövidülnek; 10-nél több képet a tartalom sémája (ALBUM_MAX_PICTURES) nem enged.
const PLANS = { 0: [], 1: [['lead', 1]], 2: [['lead', 2]], 3: [['lead', 3]], 4: [['lead', 3], ['close', 1]], 5: [['lead', 3], ['close', 2]], 6: [['lead', 3], ['fan', 3]], 7: [['lead', 3], ['fan', 4]], 8: [['lead', 3], ['fan', 3], ['close', 2]], 9: [['lead', 3], ['fan', 4], ['close', 2]], 10: [['lead', 3], ['fan', 5], ['close', 2]] };

export function albumBands(count) {
  let from = 0;
  return PLANS[Math.min(count, 10)].map(([kind, size]) => ({ kind, from: (from += size) - size, size }));
}

// A cím sorokra bontása a cégértáblára: legfeljebb max sor, a leghosszabb sor a lehető legrövidebb. Egyenlőségnél kevesebb sor.
// Visszaad: { breaks: hányadik szavak után törjön, lines, chars: a leghosszabb sor hossza }
export function signLines(title, max) {
  const words = String(title || '').split(/\s+/).filter(Boolean);
  const len = (a, b) => words.slice(a, b).join(' ').length;
  let best = { breaks: [], lines: 1, chars: len(0, words.length) };
  // a betűméretet a szélesség (chars) és a magasság (sorok) közül a szűkebb adja: ezt a kettőt hasonlítja
  const fit = (o) => Math.max(o.chars * 0.78, o.lines * (max > 2 ? 2.6 : 5.4));
  const walk = (start, breaks, longest) => {
    const lines = breaks.length + 1;
    const all = Math.max(longest, len(start, words.length));
    const here = { breaks, lines, chars: all };
    if (fit(here) < fit(best)) best = here;
    if (lines < max) for (let i = start + 1; i < words.length; i++) walk(i, [...breaks, i], Math.max(longest, len(start, i)));
  };
  if (words.length <= 12) walk(0, [], 0);
  return best;
}
