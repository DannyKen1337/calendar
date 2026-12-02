import { NextResponse } from 'next/server';
import { getTavernDb } from '@/lib/mongodb';
import { verifyAdmin } from '@/lib/auth';
import { canManageCategory, STORE_NAMES } from '@/lib/permissions';
import { logSystemError } from '@/lib/systemLog';
import { prereleaseSettings, MAX_CHOICES_LIMIT } from '@/lib/prerelease';
import { upcomingPrereleases, SETTINGS_ID } from '@/lib/prereleaseData';

export const dynamic = 'force-dynamic';

// Prerelease beállítások (/admin/prerelease): a választási szabály (legfeljebb hány időpont, csoportonként egy) és a
// közelgő prerelease időpontok áttekintése. Aki Pokémon eseményt kezelhet (és a tulajdonos), állíthatja.
const canEdit = (s) => canManageCategory(s, 'Pokémon TCG');

export async function GET() {
  const session = await verifyAdmin();
  if (!session) return NextResponse.json({ error: 'Nincs jogosultság.' }, { status: 401 });
  try {
    const db = await getTavernDb();
    const [doc, events] = await Promise.all([db.collection('settings').findOne({ _id: SETTINGS_ID }), upcomingPrereleases(db)]);
    return NextResponse.json({
      canEdit: canEdit(session),
      settings: prereleaseSettings(doc),
      events: events.map(e => ({ id: String(e._id), name: e.name, date: e.date, storeName: STORE_NAMES[e.store || 'debrecen'] || 'Tavern', group: String(e.prereleaseGroup || '').trim(), max: e.max_players || 0, active: e.current_players || 0, queue: e.queue_count || 0, isOpen: e.is_open === true })),
    });
  } catch (error) {
    await logSystemError('admin-prerelease GET', error);
    return NextResponse.json({ error: 'Most nem tölthető be.' }, { status: 500 });
  }
}

export async function POST(request) {
  const session = await verifyAdmin();
  if (!session) return NextResponse.json({ error: 'Nincs jogosultság.' }, { status: 401 });
  if (!canEdit(session)) return NextResponse.json({ error: 'A prerelease beállításához Pokémon események kezelése jog kell.' }, { status: 403 });
  try {
    const body = await request.json().catch(() => ({}));
    const n = Number(body.maxChoices);
    if (!Number.isInteger(n) || n < 0 || n > MAX_CHOICES_LIMIT) return NextResponse.json({ error: `Az időpontok száma 0 és ${MAX_CHOICES_LIMIT} közötti egész szám lehet (0 = korlátlan).` }, { status: 400 });
    const settings = prereleaseSettings({ maxChoices: n, onePerGroup: body.onePerGroup === true });
    const db = await getTavernDb();
    await db.collection('settings').updateOne({ _id: SETTINGS_ID }, { $set: { ...settings, updatedAt: new Date(), updatedBy: session.username } }, { upsert: true });
    await db.collection('audit_logs').insertOne({ adminName: session.username, action: 'PRERELEASE BEÁLLÍTÁS', details: `Legfeljebb ${settings.maxChoices || 'korlátlan'} időpont, csoportonként egy: ${settings.onePerGroup ? 'igen' : 'nem'}`, date: new Date() });
    return NextResponse.json({ success: true, settings });
  } catch (error) {
    await logSystemError('admin-prerelease POST', error);
    return NextResponse.json({ error: 'A mentés most nem sikerült.' }, { status: 500 });
  }
}
