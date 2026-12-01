import { SITE_URL } from '@/lib/storeInfo';
import { isTestEnv } from '@/lib/testEnv';

// /robots.txt: a keresők mindent bejárhatnak, kivéve az API-t és a szerkesztőfelületet; az oldaltérkép: /sitemap.xml.
// A tesztkörnyezetben semmit (lib/testEnv.js). A rejtett admin címe (ADMIN_PATH) szándékosan nem szerepel benne.
export default function robots() {
  if (isTestEnv()) return { rules: [{ userAgent: '*', disallow: '/' }] };
  return {
    rules: [{ userAgent: '*', allow: '/', disallow: ['/api/', '/admin', '/weblapteszt/'] }],
    sitemap: `${SITE_URL.replace(/\/$/, '')}/sitemap.xml`,
    host: SITE_URL,
  };
}
