// Mentés visszatöltése (2026-11-30): egy napi / kézi / letöltött mentés (lib/dbDump.js) betöltése egy adatbázisba.
//   node scripts/mentes-visszatoltes.mjs <mentés.json> [--db TavernTeszt] [--eles]
// Alapból a teszt adatbázisba (TavernTeszt) tölt; az élőbe („Tavern”) csak --eles kapcsolóval, és a megerősítés
// beírása után. A cél adatbázis érintett gyűjteményei lecserélődnek (a többihez nem nyúl).
// A kapcsolódás: MONGODB_URI, ennek hiányában a tesztkörnyezet beállítófájlja (~/Library/Application Support/TavernTeszt/env,
// Windowson %APPDATA%\TavernTeszt\env).
// Jelszavak: a mentésben nincsenek (biztonsági okból). Ha a cél adatbázisban ugyanaz a fiók már megvan, a jelszava és a
// munkamenet-verziója megmarad; a többi fióknak új ideiglenes jelszó kell (a tulajdonos adja a Felhasználók oldalon).
// Formátum: az új (EJSON) mentés pontosan visszajön; a régi (sima JSON) mentésnél a dátumok (…Z végű ISO szöveg) és a
// 24 jegyű _id-k visszaalakulnak, a többi azonosító-mező szöveg marad.
import { readFileSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { parseEnv } from 'node:util';
import { createInterface } from 'node:readline/promises';
import { MongoClient, ObjectId, BSON } from 'mongodb';

const KEYS = {
  tournaments: 'tournaments', registrations: 'registrations', users: 'users', logs: 'audit_logs', blacklist: 'blacklist',
  settings: 'settings', preorderProducts: 'preorder_products', preorders: 'preorders', leagues: 'leagues',
  leaguePlayers: 'league_players', leagueSessions: 'league_sessions', leagueSeasons: 'league_seasons',
  userGroups: 'user_groups', players: 'players', externalRegistrations: 'external_registrations',
  attendanceHistory: 'attendance_history', tableBookings: 'table_bookings', storeBookings: 'store_bookings',
  messageThreads: 'message_threads', inboxMails: 'inbox_mails', websiteContent: 'website_content', websitePosts: 'website_posts',
};
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;
const HEX24 = /^[0-9a-f]{24}$/i;

// régi (sima JSON) mentés: a dátumok és a _id-k visszaalakítása
function revive(v, key) {
  if (Array.isArray(v)) return v.map(x => revive(x));
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, revive(x, k)]));
  if (typeof v === 'string') {
    if (key === '_id' && HEX24.test(v)) return new ObjectId(v);
    if (ISO.test(v)) return new Date(v);
  }
  return v;
}

export function parseDump(text) {
  const isEjson = /"format"\s*:\s*"tavern-ejson-1"/.test(text.slice(0, 2000)) || /"\$oid"|"\$date"/.test(text);
  return isEjson ? BSON.EJSON.parse(text, { relaxed: true }) : revive(JSON.parse(text));
}

// a mentés gyűjteményei: { név: dokumentumok }
export function dumpCollections(dump) {
  const out = {};
  for (const [key, name] of Object.entries(KEYS)) if (Array.isArray(dump[key])) out[name] = dump[key];
  for (const [name, docs] of Object.entries(dump.collections || {})) if (Array.isArray(docs)) out[name] = docs;
  return out;
}

export async function restoreDump(db, dump, { log = console.log } = {}) {
  const cols = dumpCollections(dump);
  // a már meglévő fiókok jelszava marad (a mentésben nincs jelszó)
  const keep = new Map((await db.collection('users').find({}, { projection: { password: 1, sessionVersion: 1 } }).toArray()).map(u => [String(u._id), u]));
  let noPassword = 0;
  if (cols.users) {
    cols.users = cols.users.map(u => {
      const old = keep.get(String(u._id));
      if (old?.password) return { ...u, password: old.password, ...(old.sessionVersion != null && { sessionVersion: old.sessionVersion }) };
      noPassword += 1;
      return u;
    });
  }
  const counts = {};
  for (const [name, docs] of Object.entries(cols)) {
    await db.collection(name).drop().catch(() => {});
    for (let i = 0; i < docs.length; i += 500) await db.collection(name).insertMany(docs.slice(i, i + 500), { ordered: false });
    counts[name] = docs.length;
    log(`  ${name}: ${docs.length}`);
  }
  return { counts, noPassword };
}

function mongoUri() {
  if (process.env.MONGODB_URI) return process.env.MONGODB_URI;
  const file = process.platform === 'win32' ? join(process.env.APPDATA || homedir(), 'TavernTeszt', 'env') : join(homedir(), 'Library', 'Application Support', 'TavernTeszt', 'env');
  if (existsSync(file)) return parseEnv(readFileSync(file, 'utf8')).MONGODB_URI;
  return '';
}

async function main() {
  const args = process.argv.slice(2);
  const file = args.find(a => !a.startsWith('--'));
  const dbName = args.includes('--db') ? args[args.indexOf('--db') + 1] : 'TavernTeszt';
  if (!file || !existsSync(file)) { console.error('Használat: node scripts/mentes-visszatoltes.mjs <mentés.json> [--db TavernTeszt] [--eles]'); process.exit(1); }
  if (dbName === 'Tavern') {
    if (!args.includes('--eles')) { console.error('Az élő adatbázisba („Tavern”) csak --eles kapcsolóval lehet visszatölteni.'); process.exit(1); }
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    const answer = await rl.question('FIGYELEM: az ÉLŐ adatbázis érintett gyűjteményei lecserélődnek. Ha biztos vagy, írd be: VISSZATÖLTÉS\n> ');
    rl.close();
    if (answer.trim() !== 'VISSZATÖLTÉS') { console.error('Megszakítva.'); process.exit(1); }
  }
  const uri = mongoUri();
  if (!uri) { console.error('Nincs MONGODB_URI (és a tesztkörnyezet beállítófájljában sincs).'); process.exit(1); }
  const dump = parseDump(readFileSync(file, 'utf8'));
  console.log(`Mentés: ${dump.exportDate ? new Date(dump.exportDate).toLocaleString('hu-HU') : '?'} (${dump.format || 'régi JSON'}) → ${dbName}`);
  const client = await new MongoClient(uri).connect();
  try {
    const { counts, noPassword } = await restoreDump(client.db(dbName), dump);
    console.log(`Kész: ${Object.keys(counts).length} gyűjtemény, ${Object.values(counts).reduce((a, b) => a + b, 0)} dokumentum.`);
    if (noPassword) console.log(`${noPassword} fióknak nincs jelszava (a mentésben nincs jelszó): új ideiglenes jelszó kell nekik.`);
  } finally {
    await client.close();
  }
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop())) await main();
