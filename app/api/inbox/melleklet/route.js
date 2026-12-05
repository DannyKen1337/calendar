import { NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import sharp from 'sharp';
import { getTavernDb } from '@/lib/mongodb';
import { verifyAdmin } from '@/lib/auth';
import { hasFeature } from '@/lib/permissions';
import { logSystemError } from '@/lib/systemLog';
import { attachmentStore } from '@/lib/attachmentStore';
import { filesReady, kindOf, loadAttachments } from '@/lib/mailAttachments';
import { connectImap, INBOX, isTransientMailError, mailboxOn } from '@/lib/mailboxSync';
import { canSeeThread, THREADS } from '@/lib/messages';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

// Egy beérkezett levél mellékletei (lib/mailAttachments.js). ?id=<levél> a „Beérkezett levelek” joggal, vagy ?szal=&uzenet= egy
// szervezői üzenet válaszánál annak, aki a szálat látja. Fájl nélkül a lista; &n=0 a fájl; &kicsi=1 előnézeti kép; &letolt=1 letöltés.
const bad = (error, status = 400) => NextResponse.json({ error }, { status, headers: { 'Cache-Control': 'no-store' } });
const THUMB = 480;

async function findMail(db, session, q) {
  const col = db.collection(INBOX);
  if (q.get('id')) return hasFeature(session, 'mailbox') ? col.findOne({ _id: q.get('id') }) : null;
  const threadId = q.get('szal') || '';
  if (!/^[0-9a-f]{24}$/.test(threadId)) return null;
  const thread = await db.collection(THREADS).findOne({ _id: new ObjectId(threadId) });
  const message = thread && canSeeThread(session, thread) ? (thread.messages || []).find(m => m.id === q.get('uzenet') && m.dir === 'in') : null;
  return message?.emailId ? col.findOne({ _id: message.emailId }) : null;
}

// A mellékletek, ha kell, a postafiókból; { mail, files } (files: tartalommal, ha most jött)
async function ready(db, mail, store, needContent) {
  if (filesReady(mail, !!store) && !(needContent && !store)) return { mail, files: null };
  if (!mailboxOn()) return { mail, files: null, offline: true };
  const client = await connectImap(mail.box || 'info');
  try {
    const res = await loadAttachments(db, INBOX, mail, { client, store });
    return { mail: await db.collection(INBOX).findOne({ _id: mail._id }), files: res.attachments };
  } finally { await client.logout().catch(() => {}); }
}

const fileName = (name) => `filename="${name.normalize('NFD').replace(/[^\x20-\x7e]/g, '').replace(/["\\]/g, '') || 'melleklet'}"; filename*=UTF-8''${encodeURIComponent(name).replace(/['()*]/g, c => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)}`;
const streamOf = (buf) => new Blob([buf]).stream();

export async function GET(request) {
  try {
    const session = await verifyAdmin();
    if (!session) return bad('Jogosulatlan hozzáférés', 401);
    const q = new URL(request.url).searchParams;
    const db = await getTavernDb();
    const found = await findMail(db, session, q);
    if (!found) return bad('A levél nem található.', 404);
    const store = attachmentStore();
    const n = q.has('n') ? Number(q.get('n')) : null;
    const { mail, files, offline } = await ready(db, found, store, n !== null);
    if (mail.filesMissing) return bad('Ez a levél már nincs meg a postafiókban, ezért a melléklete nem nyitható meg.', 404);
    if (n === null) {
      if (offline && !mail.filesAt) return bad('A mellékletekhez a postafiók olvasása kell, ami itt nincs beállítva.', 409);
      return NextResponse.json({ attachments: (mail.attachments || []).map(a => ({ filename: a.filename, size: a.size, type: a.type, kind: kindOf(a.type) })), tooBig: !!mail.tooBig, text: mail.text || '' }, { headers: { 'Cache-Control': 'no-store' } });
    }
    const meta = Number.isInteger(n) ? mail.attachments?.[n] : null;
    if (!meta) return bad('A melléklet nem található.', 404);
    const stream = files?.[n]?.content ? streamOf(files[n].content) : store && meta.path ? await store.open(meta.path) : null;
    if (!stream) return bad('A melléklet most nem nyitható meg.', 404);

    const kind = kindOf(meta.type);
    const headers = { 'Cache-Control': 'private, max-age=3600', 'X-Content-Type-Options': 'nosniff' };
    if (q.get('kicsi') === '1') {
      if (kind !== 'image') return bad('Ehhez nincs előnézet.', 415);
      try {
        const small = await sharp(Buffer.from(await new Response(stream).arrayBuffer())).autoOrient().resize({ width: THUMB, height: THUMB, fit: 'inside', withoutEnlargement: true }).webp({ quality: 78 }).toBuffer();
        return new Response(small, { headers: { ...headers, 'Content-Type': 'image/webp' } });
      } catch { return bad('Ehhez a képhez nincs előnézet.', 415); }
    }
    // a böngészőben csak a kép és a PDF nyílhat meg (a típus a fájl tartalmából jön); minden más letöltődik
    const show = kind !== 'file' && q.get('letolt') !== '1';
    return new Response(stream, { headers: {
      ...headers,
      'Content-Type': kind === 'file' ? 'application/octet-stream' : meta.type,
      'Content-Disposition': `${show ? 'inline' : 'attachment'}; ${fileName(meta.filename)}`,
      ...(kind !== 'pdf' && { 'Content-Security-Policy': "default-src 'none'; sandbox" }),
    } });
  } catch (error) {
    if (!isTransientMailError(error)) await logSystemError('levél melléklete', error);
    return bad('A melléklet most nem érhető el. Próbáld újra egy perc múlva.', 502);
  }
}
