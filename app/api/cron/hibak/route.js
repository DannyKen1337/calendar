import { NextResponse } from 'next/server';
import { isCronAuthorized } from '@/lib/cronAuth';
import { getTavernDb } from '@/lib/mongodb';
import { recordRun } from '@/lib/systemLog';
import { isMailConfigured, sendMail, appUrl } from '@/lib/mailer';
import { adminPath } from '@/lib/adminGate';
import { runErrorDigest } from '@/lib/errorDigest';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// Napi hibaösszesítő (Vercel cron, lib/errorDigest.js): ha az előző óta új szerverhiba jött, levél az ERROR_DIGEST_TO
// címre. A levél linkje az admin belépője (a rejtett admin címe: csak a tulajdonosnak megy).
export async function GET(request) {
  if (!isCronAuthorized(request)) return NextResponse.json({ error: 'Jogosulatlan hozzáférés' }, { status: 401 });
  try {
    const result = await recordRun('hibak', async () => {
      const db = await getTavernDb();
      const to = String(process.env.ERROR_DIGEST_TO || '').trim();
      if (!isMailConfigured()) return { sent: false, reason: 'nincs e-mail beállítás' };
      return runErrorDigest(db, { send: sendMail, to, link: `${appUrl(request)}${adminPath() || '/admin'}` });
    });
    return NextResponse.json({ success: true, ...result });
  } catch {
    return NextResponse.json({ error: 'A futás nem sikerült.' }, { status: 500 });
  }
}
