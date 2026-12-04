// A tesztszerverbe töltve (FAKE_PRIVATE_BLOB=1): a zárt tárhely fájljainak olvasása (@vercel/blob get) a valódi cím helyett a
// hamis Blob API-ból jön (tests/e2e/fake-blob.mjs, 25876-os port; a tesztfájl indítja). A termékkód változatlan.
import { Agent, setGlobalDispatcher } from 'undici';

// a Node saját fetch-e az első használatkor felülírná a közös beállítást, ezért előbb azt töltjük be
await fetch('data:,');
setGlobalDispatcher(new Agent().compose((dispatch) => (opts, handler) => {
  const origin = String(opts.origin || '');
  if (!/\.private\.blob\.vercel-storage\.com$/.test(origin)) return dispatch(opts, handler);
  const url = origin + String(opts.path).split('?')[0];
  return dispatch({ ...opts, origin: 'http://127.0.0.1:25876', path: `/__file?url=${encodeURIComponent(url)}` }, handler);
}));
