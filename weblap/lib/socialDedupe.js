// A boltok egymás posztjait gyakran megosztják: ugyanaz a poszt ne kerüljön ki kétszer a weboldalra.
//  1. Megosztás: a Facebook a megosztott posztnál megadja az eredetit (parent_id). Az azonosító eleje (az oldal) a
//     megosztásnál más szám is lehet, a vége (a poszt) ugyanaz, ezért a végük szerint párosítunk. Ha az eredeti egy
//     másik bolt posztjaként már szerepel, csak az eredeti marad.
//  2. Ugyanaz a szöveg két boltnál, megosztás nélkül (kézzel kirakva mindkét oldalra): a korábbi marad.
// A bolt saját régi posztjának megosztása (új szöveggel) megmarad: az új poszt, nem ismétlés.
// posts: [{ store, id, parentId, text, date }]; a sorrend megmarad.
const tail = (id) => String(id || '').split('_').pop();
const norm = (text) => String(text || '').normalize('NFKC').toLowerCase().replace(/https?:\/\/\S+/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const MIN_TEXT = 20;

export function dedupeSharedPosts(posts) {
  const byTail = new Map(posts.map(p => [tail(p.id), p]));
  const isCrossShare = (p) => {
    const orig = p.parentId ? byTail.get(tail(p.parentId)) : null;
    return !!orig && orig !== p && orig.store !== p.store;
  };
  // azonos szöveg: a legkorábbi marad (más boltnál ugyanaz a szöveg ismétlés)
  const firstByText = new Map();
  for (const p of [...posts].sort((a, b) => String(a.date).localeCompare(String(b.date)))) {
    if (isCrossShare(p)) continue;
    const key = norm(p.text);
    if (key.length >= MIN_TEXT && !firstByText.has(key)) firstByText.set(key, p);
  }
  return posts.filter(p => {
    if (isCrossShare(p)) return false;
    const first = firstByText.get(norm(p.text));
    return !first || first === p || first.store === p.store;
  });
}
