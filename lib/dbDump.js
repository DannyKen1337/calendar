// A teljes adatbázis mentése (Továbbiak › Teljes adatbázis mentés, a Rendszer oldal „Mentés most”, a napi mentés):
// jelszó-hash és titkos kulcsok nélkül. Mellette a levelek, üzenetszálak, foglalások és a játékos bázis is.
// 2026-11-30 óta: (1) minden további gyűjtemény is bekerül a `collections` alá (kivéve: SKIP), így egy új gyűjtemény
// sem marad ki; (2) a fájl EJSON (dumpToText): a dátum és az azonosító típusa is megmarad, így pontosan visszatölthető
// (scripts/mentes-visszatoltes.mjs). A régi (sima JSON) mentéseket a visszatöltő is kezeli.
import { BSON } from 'mongodb';

export const DUMP_FORMAT = 'tavern-ejson-1';
// a mentés kulcsai és a gyűjtemények (a visszatöltő is ezt használja)
export const DUMP_KEYS = {
  tournaments: 'tournaments', registrations: 'registrations', users: 'users', logs: 'audit_logs', blacklist: 'blacklist',
  settings: 'settings', preorderProducts: 'preorder_products', preorders: 'preorders', leagues: 'leagues',
  leaguePlayers: 'league_players', leagueSessions: 'league_sessions', leagueSeasons: 'league_seasons',
  userGroups: 'user_groups', players: 'players', externalRegistrations: 'external_registrations',
  attendanceHistory: 'attendance_history', tableBookings: 'table_bookings', storeBookings: 'store_bookings',
  messageThreads: 'message_threads', inboxMails: 'inbox_mails', websiteContent: 'website_content', websitePosts: 'website_posts',
};
// nem kerül a mentésbe: a belépési számlálók, a telefonos feliratkozások kulcsai, a rendszernapló
export const DUMP_SKIP = new Set(['rate_limits', 'push_subscriptions', 'public_push', 'system_errors', 'system_runs']);

// a mentés szövegként (a tárhelyre és a letöltéshez): EJSON, a típusokkal
export const dumpToText = (dump, space = 1) => BSON.EJSON.stringify(dump, undefined, space, { relaxed: true });

export async function buildDbDump(db) {
  const [tournaments, registrations, users, logs, blacklist, settings, preorderProducts, preorders, leagues, leaguePlayers, leagueSessions, leagueSeasons] = await Promise.all([
    db.collection('tournaments').find({}).toArray(),
    db.collection('registrations').find({}).toArray(),
    db.collection('users').find({}, { projection: { password: 0 } }).toArray(), // Jelszavakat sosem exportálunk!
    db.collection('audit_logs').find({}).sort({ date: -1 }).toArray(),
    db.collection('blacklist').find({}).toArray(),
    db.collection('settings').find({}).toArray(),
    db.collection('preorder_products').find({}).toArray(),
    db.collection('preorders').find({}).toArray(),
    db.collection('leagues').find({}).toArray(),
    db.collection('league_players').find({}).toArray(),
    db.collection('league_sessions').find({}).toArray(),
    db.collection('league_seasons').find({}).toArray(),
  ]);
  // a többi gyűjtemény (a telefonos feliratkozások kulcsai és a belépési számlálók nem kellenek a mentésbe)
  const more = {};
  for (const [key, name] of [['userGroups', 'user_groups'], ['players', 'players'], ['externalRegistrations', 'external_registrations'], ['attendanceHistory', 'attendance_history'], ['tableBookings', 'table_bookings'], ['storeBookings', 'store_bookings'], ['messageThreads', 'message_threads'], ['inboxMails', 'inbox_mails'], ['websiteContent', 'website_content'], ['websitePosts', 'website_posts']]) {
    more[key] = await db.collection(name).find({}).toArray();
  }

  // minden más gyűjtemény (pl. a külső jelentkezések eseményei, a kirakott hírek, a régi alkalmazások adatai)
  const known = new Set([...Object.values(DUMP_KEYS), ...DUMP_SKIP]);
  const collections = {};
  for (const { name } of await db.listCollections({}, { nameOnly: true }).toArray()) {
    if (known.has(name) || name.startsWith('system.')) continue;
    collections[name] = await db.collection(name).find({}).toArray();
  }

  return {
    format: DUMP_FORMAT,
    exportDate: new Date(),
    tournaments,
    registrations,
    users,
    logs,
    blacklist,
    // a titkos kulcsok (pl. a telefonos értesítések VAPID-kulcsa) nem kerülnek a letöltött fájlba
    settings: settings.map(({ privateKey, ...doc }) => (privateKey ? { ...doc, privateKey: '(kihagyva)' } : doc)),
    preorderProducts,
    preorders,
    leagues,
    leaguePlayers,
    leagueSessions,
    leagueSeasons,
    ...more,
    collections,
  };
}
