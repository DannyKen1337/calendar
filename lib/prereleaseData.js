// Prerelease oldal adatai (lib/prerelease.js): a közelgő (mai vagy későbbi) prerelease események a nyilvános mezőkkel és
// a jelentkezők nyilvános nevével (jelentkezési sorrendben, a várólista sorszámmal), valamint a választási szabály.
import { getTavernDb } from '@/lib/mongodb';
import { attachPublicAttendees } from '@/lib/attendance';
import { STORE_NAMES } from '@/lib/permissions';
import { prereleaseSettings } from '@/lib/prerelease';

export const SETTINGS_ID = 'prerelease';
// a mai nap (Budapest) „ÉÉÉÉ-HH-NN” alakban: az események dátuma „ÉÉÉÉ-HH-NNTÓÓ:PP”, így szövegként összevethető
export const todayBudapest = (now = new Date()) => now.toLocaleDateString('sv-SE', { timeZone: 'Europe/Budapest' });

export async function upcomingPrereleases(db, now = new Date()) {
  return db.collection('tournaments').find({ eventType: 'prerelease', date: { $gte: todayBudapest(now) } }).sort({ date: 1 }).toArray();
}

export async function loadPrereleasePage(now = new Date()) {
  const db = await getTavernDb();
  const [settingsDoc, events] = await Promise.all([
    db.collection('settings').findOne({ _id: SETTINGS_ID }),
    upcomingPrereleases(db, now),
  ]);
  const ids = events.map(e => String(e._id));
  const regs = ids.length ? await db.collection('registrations').find({ tournamentId: { $in: ids } }, { projection: { tournamentId: 1, username: 1, name: 1, status: 1, date: 1 } }).toArray() : [];
  const withNames = attachPublicAttendees(events, regs);
  return {
    settings: prereleaseSettings(settingsDoc),
    events: withNames.map(e => ({
      id: String(e._id), name: e.name, date: e.date, store: e.store || 'debrecen', storeName: STORE_NAMES[e.store || 'debrecen'] || 'Tavern',
      category: e.category || '', imageUrl: e.imageUrl || '', description: e.description || '',
      max_players: e.max_players || 0, current_players: e.current_players || 0, queue_count: e.queue_count || 0,
      is_open: e.is_open === true, group: String(e.prereleaseGroup || '').trim(), attendees: e.attendees,
    })),
  };
}
