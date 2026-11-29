import { NextResponse } from 'next/server';
import { isCronAuthorized } from '@/lib/cronAuth';
import { getTavernDb } from '@/lib/mongodb';
import { recordRun } from '@/lib/systemLog';
import { runDailyBackup } from '@/lib/dailyBackup';

export const dynamic = 'force-dynamic';
// a teljes adatbázis feltöltése időbe telhet
export const maxDuration = 300;

// Napi teljes mentés a zárt mentési tárhelyre (Vercel Cron, naponta; lib/dailyBackup.js). Az eredmény és a hiba a
// tulajdonosi Rendszer oldalon látszik.
export async function GET(request) {
  if (!isCronAuthorized(request)) return NextResponse.json({ error: 'Jogosulatlan hozzáférés' }, { status: 401 });
  try {
    const result = await recordRun('backup', async () => runDailyBackup(await getTavernDb()));
    return NextResponse.json({ success: true, ...result });
  } catch {
    return NextResponse.json({ error: 'A mentés nem sikerült.' }, { status: 500 });
  }
}
