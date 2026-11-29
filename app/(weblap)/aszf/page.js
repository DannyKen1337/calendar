import LegalPage from '@/weblap/components/LegalPage';
import { getContent } from '@/weblap/lib/content';

// Kérésenként renderelődik (a CSP nonce-a miatt, lásd app/(weblap)/layout.js)
export const dynamic = 'force-dynamic';
export const metadata = { title: 'Általános szerződési feltételek – Tavern', description: 'A Tavern webáruházának általános szerződési feltételei.' };

export default async function Aszf() {
  return <LegalPage doc="aszf" content={await getContent()} />;
}
