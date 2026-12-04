// Az album képeinek elrendezése. 10 képre tervezve: egy nagy és két kisebb, utána öt kiterített lap, végül a záró páros.
// Kevesebb képnél a sávok rövidülnek; 10-nél több képet a tartalom sémája (ALBUM_MAX_PICTURES) nem enged.
const PLANS = { 0: [], 1: [['lead', 1]], 2: [['lead', 2]], 3: [['lead', 3]], 4: [['lead', 3], ['close', 1]], 5: [['lead', 3], ['close', 2]], 6: [['lead', 3], ['fan', 3]], 7: [['lead', 3], ['fan', 4]], 8: [['lead', 3], ['fan', 3], ['close', 2]], 9: [['lead', 3], ['fan', 4], ['close', 2]], 10: [['lead', 3], ['fan', 5], ['close', 2]] };

export function albumBands(count) {
  let from = 0;
  return PLANS[Math.min(count, 10)].map(([kind, size]) => ({ kind, from: (from += size) - size, size }));
}

// A cím szavai; a magában álló jel (pl. „–”) az előző szóhoz tartozik, hogy ne kezdjen sort
export function signWords(title) {
  return String(title || '').split(/\s+/).filter(Boolean).reduce((out, w) => {
    if (out.length && !/[\p{L}\p{N}]/u.test(w)) out[out.length - 1] += `\u00a0${w}`; else out.push(w);
    return out;
  }, []);
}

// A cégértábla belső mérete a tábla szélességének százalékában (cqw); az album.module.css ugyanezekkel számol betűméretet
export const SIGN_WIDE = { height: 11.4, lines: 3 };
export const SIGN_TALL = { height: 24, lines: 4 };
export const SIGN_TEXT = 85;
// több sornál az ékezeteknek hely kell a sorok között
const rowsHeight = (lines) => 1 + (lines - 1) * 1.12;

// A cím sorokra bontása úgy, hogy a betű a lehető legnagyobb legyen: a sorok száma a magasságból, a leghosszabb sor a
// szélességből vesz el. Egyenlőségnél kevesebb sor. Visszaad: { breaks: hányadik szavak előtt törjön, lines, chars }
export function signLines(title, { height, lines: max }) {
  const words = signWords(title);
  const len = (from, to) => words.slice(from, to).join(' ').length;
  const size = (o) => Math.min(height / rowsHeight(o.lines), SIGN_TEXT / Math.max(o.chars, 1));
  let best = null;
  for (let lines = 1; lines <= Math.min(max, words.length || 1); lines++) {
    // a legrövidebb „leghosszabb sor” ennyi sorral: a sorhosszt addig növeljük, amíg a szavak elférnek
    const longest = Math.max(0, ...words.map(w => w.length));
    for (let chars = Math.max(longest, Math.ceil(len(0, words.length) / lines) - 1); ; chars++) {
      const breaks = [];
      let start = 0;
      for (let i = 1; i < words.length; i++) if (len(start, i + 1) > chars) { breaks.push(i); start = i; }
      if (breaks.length + 1 > lines) continue;
      const edges = [0, ...breaks, words.length];
      const option = { breaks, lines: breaks.length + 1, chars: Math.max(...edges.slice(1).map((e, i) => len(edges[i], e))) };
      if (!best || size(option) > size(best) + 0.01) best = option;
      break;
    }
  }
  return best;
}
