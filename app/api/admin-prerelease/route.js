import { NextResponse } from 'next/server';
import { getTavernDb } from '@/lib/mongodb';
import { verifyAdmin } from '@/lib/auth';
import { canManageStore, canPrerelease } from '@/lib/permissions';
import { logSystemError } from '@/lib/systemLog';
import { checkNewDates, MAX_CHOICES_LIMIT, PRERELEASE_CITIES, isCity } from '@/lib/prerelease';
import { citySettings, upcomingPrereleases, SETTINGS_ID } from '@/lib/prereleaseData';
import { budapestDateTime } from '@/lib/eventDates';
import { getGameColor } from '@/lib/gameConfig';
import { refreshPublic, TAG } from '@/lib/publicCache';

export const dynamic = 'force-dynamic';

// Pokémon prerelease beállítások (/admin/prerelease): városonként a választási szabály (legfeljebb hány időpont, csoportonként
// egy); az időpontok az admin közös adatából jönnek. A „Pokémon prerelease” és a Pokémon játék joga kell hozzá; hogy melyik városé, azt a bolt
// joga dönti el (a város valamelyik boltja). POST: a szabály mentése; action: 'open':
// az oldal ki- és bekapcsolása; action: 'create': több időpont egyszerre, csoportonként.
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

// Több időpont egyszerre (components/PrereleaseNewDates.jsx): előbb minden sort ellenőriz, és csak akkor ment, ha mind jó
async function createDates(session, body) {
  const db = await getTavernDb();
  const stores = PRERELEASE_CITIES[body.city].stores.filter(s => canManageStore(session, s));
  const { events, errors } = checkNewDates({ name: body.name, groups: body.groups, stores, existing: await upcomingPrereleases(db, body.city), now: budapestDateTime(Date.now()) });
  const first = Object.values(errors)[0];
  if (first) return NextResponse.json({ error: first, errors }, { status: 400 });
  const description = typeof body.description === 'string' ? body.description.trim().slice(0, 5000) : '';
  const color = getGameColor({ category: 'Pokémon TCG' });
  await db.collection('tournaments').insertMany(events.map(e => ({
    ...e, category: 'Pokémon TCG', eventType: 'prerelease', description, color, imageUrl: '', external_url: '', isExternalEvent: false, isFeatured: false,
    isOpenAttendance: false, decklistEnabled: false, hosts: [], current_players: 0, queue_count: 0, is_open: true, created_at: new Date(),
  })));
  await db.collection('audit_logs').insertOne({ adminName: session.username, action: 'ÚJ ESEMÉNY', details: `Létrehozta: ${events[0].name}, ${PRERELEASE_CITIES[body.city].name}, ${events.length} időpont (${events.map(e => e.date.replace('T', ' ')).join(', ')})`, date: new Date() });
  refreshPublic(TAG.naptar);
  return NextResponse.json({ success: true, created: events.length });
}

export async function POST(request) {
  const session = await verifyAdmin();
  if (!session) return NextResponse.json({ error: 'Nincs jogosultság.' }, { status: 401 });
  if (!canPrerelease(session)) return noRight();
  try {
    const body = await request.json().catch(() => ({}));
    if (!isCity(body?.city)) return NextResponse.json({ error: 'Ismeretlen város.' }, { status: 400 });
    if (!canCity(session, body.city)) return noRight();
    if (body.action === 'create') return await createDates(session, body);
    const db = await getTavernDb();
    // csak a megadott mezőket írja, így a szabály mentése nem kapcsolja vissza az oldalt (és fordítva)
    const save = async (fields, details) => {
      const set = Object.fromEntries(Object.entries({ ...fields, updatedAt: new Date(), updatedBy: session.username }).map(([k, v]) => [`cities.${body.city}.${k}`, v]));
      const doc = await db.collection('settings').findOneAndUpdate({ _id: SETTINGS_ID }, { $set: set }, { upsert: true, returnDocument: 'after' });
      await db.collection('audit_logs').insertOne({ adminName: session.username, action: 'PRERELEASE BEÁLLÍTÁS', details: `${PRERELEASE_CITIES[body.city].name}: ${details}`, date: new Date() });
      refreshPublic(TAG.naptar);
      return NextResponse.json({ success: true, settings: citySettings(doc, body.city) });
    };
    if (body.action === 'open') return await save({ open: body.open === true }, `a jelentkező oldal ${body.open === true ? 'bekapcsolva' : 'kikapcsolva'}`);
    const n = body.maxChoices;
    if (!Number.isInteger(n) || n < 0 || n > MAX_CHOICES_LIMIT) return NextResponse.json({ error: `Az időpontok száma 0 és ${MAX_CHOICES_LIMIT} közötti egész szám lehet (0 = korlátlan).` }, { status: 400 });
    const onePerGroup = body.onePerGroup === true;
    return await save({ maxChoices: n, onePerGroup }, `${n ? `legfeljebb ${n} időpont` : 'korlátlan számú időpont'}, csoportonként egy: ${onePerGroup ? 'igen' : 'nem'}`);
  } catch (error) {
    await logSystemError('admin-prerelease POST', error);
    return NextResponse.json({ error: 'A mentés most nem sikerült.' }, { status: 500 });
  }
}
