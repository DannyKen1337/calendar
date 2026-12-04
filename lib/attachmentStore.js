// A beérkezett levelek mellékleteinek zárt tárhelye: ugyanaz a privát Vercel Blob, mint a mentéseké (lib/backupStore.js), külön
// mappában. A fájlok nem nyilvánosak, csak a szerver éri el őket (app/api/inbox/melleklet). A levéllel együtt törlődnek (lib/cleanup.js).
import { del, get, put } from '@vercel/blob';

const FOLDER = 'levelek/';
const token = () => process.env.BACKUP_BLOB_READ_WRITE_TOKEN;

const store = {
  async save(name, content, type) {
    const res = await put(`${FOLDER}${name}`, content, { access: 'private', token: token(), contentType: type, addRandomSuffix: false, allowOverwrite: true });
    return res.pathname;
  },
  async open(path) {
    if (!String(path).startsWith(FOLDER) || path.includes('..')) return null;
    const res = await get(path, { access: 'private', token: token() });
    return res?.stream || null;
  },
  async remove(paths) {
    const mine = paths.filter(p => String(p).startsWith(FOLDER));
    for (let i = 0; i < mine.length; i += 100) await del(mine.slice(i, i + 100), { token: token() });
  },
};

// null, ha nincs beállítva: ilyenkor a melléklet minden megnyitáskor a postafiókból jön
export const attachmentStore = () => (token() ? store : null);
