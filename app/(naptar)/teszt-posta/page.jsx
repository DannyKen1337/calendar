import { notFound } from 'next/navigation';
import { isTestEnv } from '@/lib/testEnv';
import TestMailbox from '@/components/TestMailbox';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Teszt postafiók – Tavern', robots: { index: false } };

// Csak a tesztkörnyezetben van (lib/testMailbox.js); az élő oldalon 404
export default function TestMailboxPage() {
  if (!isTestEnv()) notFound();
  return <TestMailbox />;
}
