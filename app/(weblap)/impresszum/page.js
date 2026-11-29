import LegalPage from '@/weblap/components/LegalPage';
import { getContent } from '@/weblap/lib/content';

// Kérésenként renderelődik (a CSP nonce-a miatt, lásd app/(weblap)/layout.js)
export const dynamic = 'force-dynamic';
export const metadata = { title: 'Impresszum – Tavern', description: 'A Tavern üzemeltetőjének és tárhelyszolgáltatójának adatai.' };

export default async function Impresszum() {
  return <LegalPage doc="impresszum" content={await getContent()} />;
}
