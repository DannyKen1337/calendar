import { OFFLINE_HTML } from '@/lib/offlinePage';

export const dynamic = 'force-static';

export function GET() {
  return new Response(OFFLINE_HTML, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'X-Robots-Tag': 'noindex' } });
}
