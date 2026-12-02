// Teszt postafiók (2026-12-02, a felhasználó kérése): a tesztkörnyezetben (lib/testEnv.js) minden levél ide kerül, nem a valódi
// címzetthez; a /teszt-posta oldalon olvasható, a gombjai működnek. Az élő oldalon nincs ilyen. A legutóbbi 200 levél marad meg.
import { getTavernDb } from './mongodb.js';

const KEEP = 200;
export async function storeTestMail({ to, subject, html, text }) {
  const col = (await getTavernDb()).collection('test_mails');
  await col.insertOne({ to: Array.isArray(to) ? to.join(', ') : String(to || ''), subject: subject || '', html: html || '', text: text || '', at: new Date() });
  const old = await col.find({}, { projection: { _id: 1 } }).sort({ at: -1 }).skip(KEEP).toArray();
  if (old.length) await col.deleteMany({ _id: { $in: old.map(m => m._id) } });
}
export async function listTestMails() {
  const mails = await (await getTavernDb()).collection('test_mails').find({}).sort({ at: -1 }).limit(60).toArray();
  return mails.map(m => ({ id: String(m._id), to: m.to, subject: m.subject, html: m.html, text: m.text, at: m.at }));
}
