const PATH_ADMIN = /^\/admin(\/|$)/;
let prompt = null;
let installed = false;
const listeners = new Set();
const changed = () => listeners.forEach(fn => fn());

const SW_ON = process.env.NODE_ENV === 'production';

export const isPublicTop = () => window.self === window.top && !PATH_ADMIN.test(window.location.pathname);

export const inApp = () => window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;

// Az iPad Macnek mondja magát, az érintőkijelző árulja el
export function phoneKind(ua, touch = 0) {
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && touch > 1);
  if (!ios && !/Android/.test(ua)) return '';
  if (/FBAN|FBAV|FB_IAB|Instagram|Messenger/.test(ua)) return 'masik-app';
  return ios ? 'ios' : 'android';
}

export function installState() {
  if (window.self !== window.top) return '';
  if (inApp()) return 'app';
  return installed ? 'kesz' : phoneKind(navigator.userAgent, navigator.maxTouchPoints);
}

const DISMISS_KEY = 'tavern-telepites-bezarva';
const DISMISS_MS = 30 * 24 * 60 * 60 * 1000;
let dismissed = false;

export const isDismissed = (saved, now = Date.now()) => Number(saved) > 0 && now - Number(saved) < DISMISS_MS;

// Űrlapos oldalakon (esemény, jelentkezés, előrendelés, foglalás, prerelease) nincs banner, hogy a küldés gombot ne takarja
export const isBannerPage = (path) => /^\/($|(naptar|hirek|galeria|liga)(\/|$))/.test(path);

// A szerkesztő, az előnézet, a más oldalba ágyazott naptár és a teszt postafiók nem az alkalmazás része
export const isBarPage = (path) => !/^\/(admin|weblapteszt|embed|teszt-posta)(\/|$)/.test(path);

export function bannerState() {
  const state = installState();
  if (dismissed || (state !== 'ios' && !(state === 'android' && prompt))) return '';
  try { return isDismissed(localStorage.getItem(DISMISS_KEY)) ? '' : state; } catch { return state; }
}

export function dismissBanner() {
  dismissed = true;
  try { localStorage.setItem(DISMISS_KEY, String(Date.now())); } catch { /* privát mód */ }
  changed();
}

export function subscribeInstall(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export async function askInstall() {
  if (!prompt) return false;
  const p = prompt;
  prompt = null;
  changed();
  const { outcome } = (await p.prompt()) || (await p.userChoice) || {};
  return outcome || 'dismissed';
}

export function subscribeOnline(fn) {
  window.addEventListener('online', fn);
  window.addEventListener('offline', fn);
  return () => {
    window.removeEventListener('online', fn);
    window.removeEventListener('offline', fn);
  };
}

export async function savePage(path) {
  if (!SW_ON || !navigator.serviceWorker || !isPublicTop()) return;
  const reg = await navigator.serviceWorker.ready;
  reg.active?.postMessage({ type: 'SAVE_PAGE', path });
}

// Fejlesztéskor a korábban (pl. egy helyi éles buildből) bent maradt példány is kikerül
async function setupWorker() {
  if (!navigator.serviceWorker) return;
  if (SW_ON) {
    await navigator.serviceWorker.register('/serwist/sw.js', { scope: '/', updateViaCache: 'none' });
    return;
  }
  const regs = await navigator.serviceWorker.getRegistrations();
  await Promise.all(regs.filter(r => new URL(r.scope).pathname === '/').map(r => r.unregister()));
}

export function setupApp() {
  if (!isPublicTop()) return () => {};
  const onPrompt = (e) => { e.preventDefault(); prompt = e; changed(); };
  const onInstalled = () => { installed = true; prompt = null; changed(); };
  const register = () => { setupWorker().catch(() => {}); };
  window.addEventListener('beforeinstallprompt', onPrompt);
  window.addEventListener('appinstalled', onInstalled);
  if (document.readyState === 'complete') register(); else window.addEventListener('load', register, { once: true });
  return () => {
    window.removeEventListener('beforeinstallprompt', onPrompt);
    window.removeEventListener('appinstalled', onInstalled);
    window.removeEventListener('load', register);
  };
}
