import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createSerwistRoute } from '@serwist/turbopack';
import { OFFLINE_HTML } from '@/lib/offlinePage';

const revision = (content) => createHash('sha256').update(content).digest('hex').slice(0, 16);

export const { dynamic, dynamicParams, revalidate, generateStaticParams, GET } = createSerwistRoute({
  swSrc: 'app/sw.js',
  useNativeEsbuild: true,
  globPatterns: [],
  additionalPrecacheEntries: [
    { url: '/offline', revision: revision(OFFLINE_HTML) },
    { url: '/tavern-icon-192.png', revision: revision(readFileSync('public/tavern-icon-192.png')) },
  ],
  esbuildOptions: { sourcemap: false },
});
