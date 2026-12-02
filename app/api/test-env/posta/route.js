import { NextResponse } from 'next/server';
import { isTestEnv } from '@/lib/testEnv';
import { verifyAdmin } from '@/lib/auth';
import { getTavernDb } from '@/lib/mongodb';
import { listTestMails } from '@/lib/testMailbox';

export const dynamic = 'force-dynamic';

// A teszt postafiók levelei (lib/testMailbox.js); csak a tesztkörnyezetben, belépve. DELETE: kiürítés.
const guard = async () => (!isTestEnv() ? NextResponse.json({ error: 'Nem található.' }, { status: 404 }) : !(await verifyAdmin()) ? NextResponse.json({ error: 'Lépj be.' }, { status: 401 }) : null);

export async function GET() {
  return (await guard()) || NextResponse.json({ mails: await listTestMails() }, { headers: { 'Cache-Control': 'no-store' } });
}
export async function DELETE() {
  const no = await guard();
  if (no) return no;
  await (await getTavernDb()).collection('test_mails').deleteMany({});
  return NextResponse.json({ success: true });
}
