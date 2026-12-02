// Prerelease oldal adatai (lib/prerelease.js): a közelgő (mai vagy későbbi) prerelease események a nyilvános mezőkkel és
// a jelentkezők nyilvános nevével (jelentkezési sorrendben, a várólista sorszámmal), valamint a választási szabály.
import { getTavernDb } from '@/lib/mongodb';
import { attachPublicAttendees } from '@/lib/attendance';
import { STORE_NAMES } from '@/lib/permissions';
import { STORE_INFO } from '@/lib/storeInfo';
import { prereleaseSettings, validPrice, PRERELEASE_CITIES } from '@/lib/prerelease';
import { heldCount } from '@/lib/seatHolds';

// beállítás: settings._id 'prerelease' { cities: { debrecen: { maxChoices, onePerGroup, open }, miskolc: … } }
export const SETTINGS_ID = 'prerelease';
export const citySettings = (doc, city) => prereleaseSettings(doc?.cities?.[city]);
// a mai nap (Budapest) „ÉÉÉÉ-HH-NN” alakban: az események dátuma „ÉÉÉÉ-HH-NNTÓÓ:PP”, így szövegként összevethető
export const todayBudapest = (now = new Date()) => now.toLocaleDateString('sv-SE', { timeZone: 'Europe/Budapest' });

export async function upcomingPrereleases(db, city, now = new Date()) {
  // a bolt nélküli (régi) esemény Debrecenhez tartozik
  const stores = PRERELEASE_CITIES[city].stores;
  return db.collection('tournaments').find({ eventType: 'prerelease', category: 'Pokémon TCG', date: { $gte: todayBudapest(now) }, store: { $in: city === 'debrecen' ? [...stores, null, ''] : stores } }).sort({ date: 1 }).toArray();
}

export async function loadPrereleasePage(city, now = new Date()) {
  const db = await getTavernDb();
  const settings = citySettings(await db.collection('settings').findOne({ _id: SETTINGS_ID }), city);
  if (!settings.open) return { settings, events: [] }; // kikapcsolt oldal: az időpontok és a nevek sem kerülnek ki
  const events = await upcomingPrereleases(db, city, now);
  const ids = events.map(e => String(e._id));
  const regs = ids.length ? await db.collection('registrations').find({ tournamentId: { $in: ids } }, { projection: { tournamentId: 1, username: 1, name: 1, status: 1, date: 1, pending: 1 } }).toArray() : [];
  const withNames = attachPublicAttendees(events, regs);
  return {
    settings,
    events: withNames.map(e => ({
      id: String(e._id), name: e.name, date: e.date, store: e.store || 'debrecen', storeName: STORE_NAMES[e.store || 'debrecen'] || 'Tavern',
      address: STORE_INFO[e.store || 'debrecen']?.streetAddress || '',
      max_players: e.max_players || 0, current_players: e.current_players || 0, queue_count: e.queue_count || 0,
      held: heldCount(e, now), // épp kitöltés közben tartott helyek (lib/seatHolds.js)
      price: validPrice(e.price) ? e.price : null,
      is_open: e.is_open === true, group: String(e.prereleaseGroup || '').trim(), attendees: e.attendees,
    })),
  };
}
