import { NextResponse } from 'next/server';
import { getTavernDb } from '@/lib/mongodb';
import { verifyAdmin } from '@/lib/auth';
import { canManageStore, canPrerelease } from '@/lib/permissions';
import { logSystemError } from '@/lib/systemLog';
import { prereleaseSettings, MAX_CHOICES_LIMIT, PRERELEASE_CITIES, isCity } from '@/lib/prerelease';
import { citySettings, SETTINGS_ID } from '@/lib/prereleaseData';

export const dynamic = 'force-dynamic';

// Pokémon prerelease beállítások (/admin/prerelease): városonként a választási szabály (legfeljebb hány időpont, csoportonként
// egy); az időpontok az admin közös adatából jönnek. A „Pokémon prerelease” és a Pokémon játék joga kell hozzá; hogy melyik városé, azt a bolt
// joga dönti el (a város valamelyik boltja).
const noRight = () => NextResponse.json({ error: 'Nincs jogosultságod a Pokémon prerelease-hez (a Pokémon prerelease és a Pokémon TCG jog is kell). A tulajdonos adhat hozzáférést.' }, { status: 403 });
const canCity = (session, city) => PRERELEASE_CITIES[city].stores.some(s => canManageStore(session, s));

export async function GET() {
  const session = await verifyAdmin();
  if (!session) return NextResponse.json({ error: 'Nincs jogosultság.' }, { status: 401 });
  if (!canPrerelease(session)) return noRight();
  try {
    const db = await getTavernDb();
    const doc = await db.collection('settings').findOne({ _id: SETTINGS_ID });
    return NextResponse.json({ cities: Object.keys(PRERELEASE_CITIES).filter(c => canCity(session, c)).map(id => ({ id, settings: citySettings(doc, id) })) });
  } catch (error) {
    await logSystemError('admin-prerelease GET', error);
    return NextResponse.json({ error: 'Most nem tölthető be.' }, { status: 500 });
  }
}

export async function POST(request) {
  const session = await verifyAdmin();
  if (!session) return NextResponse.json({ error: 'Nincs jogosultság.' }, { status: 401 });
  if (!canPrerelease(session)) return noRight();
  try {
    const body = await request.json().catch(() => ({}));
    if (!isCity(body?.city)) return NextResponse.json({ error: 'Ismeretlen város.' }, { status: 400 });
    if (!canCity(session, body.city)) return noRight();
    const n = body.maxChoices;
    if (!Number.isInteger(n) || n < 0 || n > MAX_CHOICES_LIMIT) return NextResponse.json({ error: `Az időpontok száma 0 és ${MAX_CHOICES_LIMIT} közötti egész szám lehet (0 = korlátlan).` }, { status: 400 });
    const settings = prereleaseSettings({ maxChoices: n, onePerGroup: body.onePerGroup === true });
    const db = await getTavernDb();
    await db.collection('settings').updateOne({ _id: SETTINGS_ID }, { $set: { [`cities.${body.city}`]: { ...settings, updatedAt: new Date(), updatedBy: session.username } } }, { upsert: true });
    await db.collection('audit_logs').insertOne({ adminName: session.username, action: 'PRERELEASE BEÁLLÍTÁS', details: `${PRERELEASE_CITIES[body.city].name}: ${settings.maxChoices ? `legfeljebb ${settings.maxChoices} időpont` : 'korlátlan számú időpont'}, csoportonként egy: ${settings.onePerGroup ? 'igen' : 'nem'}`, date: new Date() });
    return NextResponse.json({ success: true, settings });
  } catch (error) {
    await logSystemError('admin-prerelease POST', error);
    return NextResponse.json({ error: 'A mentés most nem sikerült.' }, { status: 500 });
  }
}
