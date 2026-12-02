import { NextResponse, after } from 'next/server';
import { getTavernDb } from '@/lib/mongodb';
import { isTestEnv } from '@/lib/testEnv';

export const dynamic = 'force-dynamic';

// „Változott valami?”: egyetlen szám, amely minden eseményt vagy jelentkezést érintő írás után nő (lib/publicCache.js).
// A lapok ezt kérdezik pár másodpercenként (lib/useLiveVersion.js). A CDN 1 mp-ig tárolja, így sok látogató is egy lekérdezés.
export async function GET(request) {
  try {
    // a tesztkörnyezetben nincs kétperces időzítő (app/api/cron/mailbox): a lejárt prerelease jelentkezéseket ez törli
    if (isTestEnv()) after(async () => (await import('@/app/api/actions/common')).settlePrereleases(request));
    const db = await getTavernDb();
    const doc = await db.collection('settings').findOne({ _id: 'live' }, { projection: { v: 1 } });
    return NextResponse.json({ v: doc?.v || 0 }, { headers: { 'Cache-Control': 'public, max-age=0, must-revalidate', 'Vercel-CDN-Cache-Control': 'max-age=1' } });
  } catch {
    return NextResponse.json({ error: 'Most nem elérhető.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
}
