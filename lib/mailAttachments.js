// A beérkezett levelek mellékletei (a felhasználó kérése, 2026-12-04). A postafiókból (IMAP) a Message-ID alapján keresi meg a
// levelet, így bármelyik szolgáltatónál működik (Gmail, később a tavern.hu postafiókja), és az sem baj, ha a levelet közben
// áthelyezték. A fájlokat a zárt tárhelyre is elmenti (store: lib/attachmentStore.js), hogy postafiókváltás után is meglegyenek.
// A levél dokumentumában: attachments: [{ filename, size, type, path? }], filesAt (megnézve), filesMissing (a levél már nincs meg).
// Tiszta modul (nincs „@/” import): a kapcsolatot és a tárhelyet a hívó adja (lib/mailAttachments.test.mjs).
import { createHash } from 'node:crypto';
import { simpleParser } from 'mailparser';
import { htmlToText, stripQuoted } from './messageUtils.js';

const MAX_SOURCE = 40 * 1024 * 1024; // a legnagyobb levél, amelyet megnyitunk (a Gmail 25 MB-ot enged, kódolva kb. 35)
const MIN_INLINE = 10 * 1024; // a szövegbe ágyazott, név nélküli kép ennél kisebben aláírás vagy követő pont
const MAX_TEXT = 30000;
const MAX_FAILS = 5;

// A fájl valódi típusa az első bájtjaiból: a levélben megadott típusban nem bízunk (a böngésző e szerint jelenítené meg)
export function detectType(buf) {
  if (!buf || buf.length < 12) return 'application/octet-stream';
  const ascii = (from, to) => buf.toString('latin1', from, to);
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf[0] === 0x89 && ascii(1, 4) === 'PNG') return 'image/png';
  if (/^GIF8[79]a$/.test(ascii(0, 6))) return 'image/gif';
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'image/webp';
  if (ascii(4, 8) === 'ftyp' && /^(heic|heix|hevc|mif1|msf1)$/.test(ascii(8, 12))) return 'image/heic';
  if (ascii(4, 8) === 'ftyp' && /^avi[fs]$/.test(ascii(8, 12))) return 'image/avif';
  if (ascii(0, 5) === '%PDF-') return 'application/pdf';
  return 'application/octet-stream';
}
export const kindOf = (type) => (/^image\//.test(type || '') ? 'image' : type === 'application/pdf' ? 'pdf' : 'file');

const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif', 'image/webp': 'webp', 'image/heic': 'heic', 'image/avif': 'avif', 'application/pdf': 'pdf' };
// Útvonal- és vezérlőkarakterek nélkül
const cleanName = (name) => String(name || '').replace(/[\u0000-\u001f\u007f‪-‮⁦-⁩"\\/]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 150);

// A levél mellékletei: a csatolt fájlok és a szövegbe illesztett fotók (az iPhone így küldi), az aláírások apró képei nélkül
export function pickAttachments(parsed) {
  const out = [];
  for (const a of parsed?.attachments || []) {
    const content = Buffer.isBuffer(a.content) ? a.content : null;
    const type = detectType(content);
    const size = a.size || content?.length || 0;
    const inline = a.related || a.contentDisposition === 'inline';
    if (inline && !a.filename && !(kindOf(type) === 'image' && size >= MIN_INLINE)) continue;
    const filename = cleanName(a.filename) || `${kindOf(type) === 'image' ? 'kép' : 'melléklet'}-${out.length + 1}${EXT[type] ? `.${EXT[type]}` : ''}`;
    out.push({ filename, size, type, content });
  }
  return out;
}

// A levél forrása a postafiókból: a beérkezettek, majd a többi mappa (archivált, áthelyezett, levélszemét). null: nincs meg
// (csak akkor, ha a postafiók tényleg végigkereste; megszakadt vagy elutasított keresésnél hiba, hogy később újra próbáljuk)
export async function findSource(client, mail) {
  const boxes = await client.list();
  const special = (flag) => boxes.find(b => b.specialUse === flag)?.path;
  for (const path of [...new Set(['INBOX', special('\\All'), special('\\Archive'), special('\\Junk')].filter(Boolean))]) {
    let lock;
    try { lock = await client.getMailboxLock(path); } catch (err) { if (path !== 'INBOX' && err?.responseStatus === 'NO') continue; throw err; }
    try {
      let uid = null;
      if (mail.messageId) {
        const hits = await client.search({ header: { 'message-id': mail.messageId } }, { uid: true });
        if (!Array.isArray(hits)) throw new Error('A postafiók nem engedte a keresést.');
        uid = hits.at(-1) || null;
      }
      // Message-ID nélküli levél: csak ugyanabban a postafiókban, a sorszáma szerint található meg
      else if (path === 'INBOX' && mail._id === `imap-${client.mailbox.uidValidity}-${mail.uid}`) uid = mail.uid;
      if (!uid) continue;
      const head = await client.fetchOne(String(uid), { size: true }, { uid: true });
      if (!head) continue;
      if ((head.size || 0) > MAX_SOURCE) return { tooBig: true };
      const full = await client.fetchOne(String(uid), { source: true }, { uid: true });
      if (full?.source) return { source: full.source };
    } finally { lock.release(); }
  }
  return null;
}

// Egy levél mellékletei a postafiókból; a listát a levélhez írja, a fájlokat (ha van tárhely) elmenti. client: nyitott kapcsolat.
// Visszaad: { attachments (tartalommal), missing, tooBig }
export async function loadAttachments(db, collection, mail, { client, store = null }) {
  const found = await findSource(client, mail);
  const col = db.collection(collection);
  if (!found) { await col.updateOne({ _id: mail._id }, { $set: { filesMissing: true, filesAt: new Date() } }); return { attachments: [], missing: true }; }
  if (found.tooBig) { await col.updateOne({ _id: mail._id }, { $set: { tooBig: true, filesAt: new Date() } }); return { attachments: [], tooBig: true }; }
  const parsed = await simpleParser(found.source);
  const files = pickAttachments(parsed);
  if (store) {
    const folder = createHash('sha256').update(String(mail._id)).digest('hex').slice(0, 40);
    for (const [i, f] of files.entries()) f.path = await store.save(`${folder}/${i}`, f.content, f.type);
  }
  const set = { attachments: files.map(({ filename, size, type, path }) => ({ filename, size, type, ...(path && { path }) })), filesAt: new Date(), tooBig: false };
  // a nagy levélnek eddig a szövege sem volt meg
  if (mail.tooBig && !mail.text) set.text = String(parsed.text || htmlToText(parsed.html || '')).replace(/\r\n?/g, '\n').trim().slice(0, MAX_TEXT);
  await col.updateOne({ _id: mail._id }, { $set: set, $unset: { filesMissing: '', filesFails: '' } });
  // ha szervezői üzenetre jött válasz, ott is pótoljuk a szövegét
  if (set.text && mail.threadId) await db.collection('message_threads').updateOne({ 'messages.emailId': mail._id }, { $set: { 'messages.$.text': stripQuoted(set.text) || set.text.slice(0, 5000) } });
  return { attachments: files, ...(set.text !== undefined && { text: set.text }) };
}

// Megvan-e már minden, hogy ne kelljen a postafiókhoz fordulni
export const filesReady = (mail, hasStore) => !!mail.filesAt && !mail.filesMissing && (mail.tooBig || !hasStore || (mail.attachments || []).every(a => a.path));

// A még el nem mentett mellékletek pótlása az új levelek beolvasásakor, kis adagokban. Egy hibás levél nem tartja fel a többit:
// 5 sikertelen próba után kimarad (megnyitáskor akkor is megpróbáljuk). Az első hibát a végén dobja tovább, a naplóhoz.
// box: melyik postafiók leveleit (a kapcsolat annak a fióknak a postafiókja; az alap levelein nincs box mező)
export async function saveMissing(db, collection, client, store, { max = 4, budgetMs = 20000, box = 'info' } = {}) {
  const started = Date.now();
  const todo = await db.collection(collection).find({ box: box === 'info' ? { $in: [null, 'info'] } : box, filesMissing: { $ne: true }, filesFails: { $not: { $gte: MAX_FAILS } }, $or: [{ 'attachments.0': { $exists: true }, 'attachments.path': { $exists: false } }, { tooBig: true, filesAt: { $exists: false } }] }).sort({ date: -1 }).limit(max).toArray();
  let saved = 0; let failed = null;
  for (const mail of todo) {
    if (Date.now() - started > budgetMs) break;
    try {
      await loadAttachments(db, collection, mail, { client, store });
      saved += 1;
    } catch (err) {
      failed ||= err;
      if (client.usable === false) break; // megszakadt a kapcsolat: ez nem a levél hibája
      await db.collection(collection).updateOne({ _id: mail._id }, { $inc: { filesFails: 1 } });
    }
  }
  if (failed) throw failed;
  return saved;
}
