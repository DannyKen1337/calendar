import LegalPage from '@/weblap/components/LegalPage';
import { getContent } from '@/weblap/lib/content';

// Kérésenként renderelődik (a CSP nonce-a miatt, lásd app/(weblap)/layout.js)
export const dynamic = 'force-dynamic';
export const metadata = { title: 'Adatkezelési tájékoztató – Tavern', description: 'A Tavern adatkezelési tájékoztatója.' };

export default async function Adatkezeles() {
  return <LegalPage doc="adatkezeles" content={await getContent()} />;
}
