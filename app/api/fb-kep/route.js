import { isAllowedImageUrl, SOCIAL_IMAGE_TYPES } from '@/weblap/lib/socialImage';

// A Facebook / Instagram posztok képeinek továbbítója (weblap/lib/socialImage.js): a szerver tölti le a képet a Meta
// képszerveréről, így a látogató IP-címe nem jut el a Metához. Csak a Meta képszerverei, csak kép, legfeljebb 12 MB;
// átirányításnál minden lépés címét újra ellenőrzi. A választ a Vercel CDN egy hétig, a böngésző egy napig tárolja.
export const dynamic = 'force-dynamic';

const MAX_BYTES = 12 * 1024 * 1024;
const bad = (status, text) => new Response(text, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });

export async function GET(request) {
  let target = new URL(request.url).searchParams.get('u');
  if (!isAllowedImageUrl(target)) return bad(400, 'Nem engedett kép.');
  try {
    let res;
    for (let hop = 0; hop < 4; hop++) {
      // a látogatótól semmit nem adunk tovább (süti, böngészőazonosító, hivatkozó oldal)
      res = await fetch(target, { redirect: 'manual', headers: { Accept: 'image/avif,image/webp,image/jpeg,image/png,image/gif' }, signal: AbortSignal.timeout(10000) });
      if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
        target = new URL(res.headers.get('location'), target).toString();
        if (!isAllowedImageUrl(target)) return bad(400, 'Nem engedett átirányítás.');
        continue;
      }
      break;
    }
    if (!res || !res.ok) return bad(502, 'A kép nem érhető el.');
    const type = (res.headers.get('content-type') || '').split(';')[0].trim();
    if (!SOCIAL_IMAGE_TYPES.test(type)) return bad(415, 'Nem kép.');
    if (Number(res.headers.get('content-length') || 0) > MAX_BYTES) return bad(413, 'Túl nagy kép.');
    const body = await res.arrayBuffer();
    if (body.byteLength > MAX_BYTES) return bad(413, 'Túl nagy kép.');
    return new Response(body, {
      headers: {
        'Content-Type': type,
        'Cache-Control': 'public, max-age=86400',
        'Vercel-CDN-Cache-Control': 'public, s-maxage=604800',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'",
      },
    });
  } catch {
    return bad(502, 'A kép nem érhető el.');
  }
}
