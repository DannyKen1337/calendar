// A rendszer postafiókjából (Gmail) a 12 hónapnál régebbi levelek törlése (a heti takarítás hívja: lib/cleanup.js), ahogy
// az adatkezelési tájékoztató írja (jogi/adatkezeles.md, 4.7. pont; a tulajdonosok döntése, 2026-11-29).
// Gmailnél egy IMAP-on törölt levél alapból csak archiválódik (az „Összes levél” között megmarad), ezért a régi leveleket
// az „Összes levél” mappából (special-use \All: a beérkezett ÉS a küldött levelek is) a Kukába (\Trash) helyezi át; onnan
// a Gmail 30 nap múlva végleg törli. Más szolgáltatónál (nincs \All mappa, pl. a DTank) a Beérkezett és az Elküldött
// mappából teszi át, majd a Kukából is véglegesen törli a 12 hónapnál régebbieket (2026-12-05: nem tudni, a szolgáltató
// üríti-e a Kukát, a tájékoztató pedig végleges törlést ír).
// Csak a levél dátuma (IMAP BEFORE: a beérkezés napja) számít; egy futás legfeljebb `max` levelet helyez át.
// connect: a teszthez cserélhető (alapból a beállított postafiók, lib/imapClient.js)
import { mailboxOn, connectImap } from '@/lib/imapClient';
import { mailAccounts } from '@/lib/mailer';

export const MAILBOX_RETENTION_MONTHS = 12;

// Két postafióknál (lib/mailer.js mailAccounts) mindkettőből.
export async function pruneMailbox({ months = MAILBOX_RETENTION_MONTHS, now = new Date(), max = 1000, connect = connectImap } = {}) {
  if (!mailboxOn()) return { skipped: true, moved: 0 };
  const before = new Date(now); before.setMonth(before.getMonth() - months);
  let moved = 0;
  for (const box of mailAccounts()) moved += await pruneOne(box, { before, max, connect });
  return { moved, before: before.toISOString().slice(0, 10) };
}

async function pruneOne(box, { before, max, connect }) {
  let client;
  try {
    client = await connect(box);
    const boxes = await client.list();
    const trash = boxes.find(b => b.specialUse === '\\Trash');
    if (!trash) throw new Error('A postafiókban nincs Kuka mappa, a régi levelek nem helyezhetők át.');
    const all = boxes.find(b => b.specialUse === '\\All');
    const sources = all ? [all.path] : ['INBOX', boxes.find(b => b.specialUse === '\\Sent')?.path].filter(Boolean);
    let moved = 0;
    for (const path of sources) {
      if (moved >= max) break;
      const lock = await client.getMailboxLock(path);
      try {
        const uids = ((await client.search({ before }, { uid: true })) || []).sort((a, b) => a - b).slice(0, max - moved);
        if (uids.length) {
          await client.messageMove(uids, trash.path, { uid: true });
          moved += uids.length;
        }
      } finally {
        lock.release();
      }
    }
    // nem Gmail: a Kukából is véglegesen (az IMAP-on törölt levél itt tényleg törlődik)
    if (!all) {
      const lock = await client.getMailboxLock(trash.path);
      try {
        const old = ((await client.search({ before }, { uid: true })) || []).sort((a, b) => a - b).slice(0, max);
        if (old.length) await client.messageDelete(old, { uid: true });
      } finally {
        lock.release();
      }
    }
    return moved;
  } finally {
    if (client) await client.logout().catch(() => {});
  }
}
