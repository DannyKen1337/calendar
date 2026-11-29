// A Facebook / Instagram posztok képei a saját szerverünkön keresztül (app/api/fb-kep): így a látogató böngészője nem
// a Meta szervereiről tölti őket, és a Meta nem látja a látogató IP-címét (adatkezelési tájékoztató, 4.11. pont).
// Csak a Meta képszerverei engedettek (különben a továbbító bármit letölthetne: SSRF).
export const SOCIAL_IMAGE_HOSTS = /(^|\.)(fbcdn\.net|fbsbx\.com|cdninstagram\.com)$/i;
export const SOCIAL_IMAGE_TYPES = /^image\/(jpeg|png|webp|gif|avif)$/i;

export function isAllowedImageUrl(raw) {
  let u;
  try { u = new URL(String(raw || '')); } catch { return false; }
  return u.protocol === 'https:' && !u.username && !u.password && (!u.port || u.port === '443') && SOCIAL_IMAGE_HOSTS.test(u.hostname);
}

// a kép címe a továbbítón át; ami nem a Meta képe (pl. a tesztek data: képe), az marad
export const viaImageProxy = (url) => (isAllowedImageUrl(url) ? `/api/fb-kep?u=${encodeURIComponent(url)}` : url);
