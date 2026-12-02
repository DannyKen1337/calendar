// Helytartás a prerelease oldalon (2026-12-02, a felhasználó kérése): aki kijelöl egy dátumot, annak 1 percre fenntartjuk a
// helyét, amíg kitölti az adatait (gépelés közben meghosszabbodik; ha elhagyja az oldalt, rögtön felszabadul). A foglalások
// az esemény dokumentumában vannak (tournaments.holds: [{ h, ip, until }]), így egyetlen atomi művelet dönti el, jut-e még hely:
// két ember nem kaphatja meg ugyanazt. A nyilvános és az admin adatból a holds mező kimarad.
import { createHash } from 'node:crypto';

export const HOLD_SECONDS = 60;
export const HOLDS_PER_IP = 10; // eseményenként egy hálózatról (bolti wifi) legfeljebb ennyi; fölötte is lehet jelentkezni, csak tartás nélkül
export const validHolder = (h) => typeof h === 'string' && /^[a-zA-Z0-9-]{16,64}$/.test(h);
export const ipKey = (ip) => createHash('sha256').update(`hold|${ip}`).digest('hex').slice(0, 16);

// Mongo-kifejezés: hány élő foglalás van (a sajátot nem számolva)
const activeHolds = (now, extra = []) => ({ $size: { $filter: { input: { $ifNull: ['$holds', []] }, cond: { $and: [{ $gt: ['$$this.until', now] }, ...extra] } } } });
export const othersHeld = (now, holder = '') => activeHolds(now, [{ $ne: ['$$this.h', holder] }]);
// van-e szabad hely úgy, hogy a mások által tartott helyek foglaltnak számítanak
export const hasFreeSeat = (holder = '', now = new Date()) => ({ $lt: [{ $add: ['$current_players', othersHeld(now, holder)] }, '$max_players'] });
export const heldCount = (evt, now = new Date()) => (evt?.holds || []).filter(x => new Date(x.until) > now).length;

// A böngésző foglalásai legyenek pontosan ezek: a többit elengedi, ezeket megkéri vagy meghosszabbítja. Vissza: amit megkapott.
export async function setHolds(db, { holder, ip, wantedIds, allIds, now = new Date() }) {
  const col = db.collection('tournaments');
  const wanted = new Set(wantedIds.map(String));
  await col.updateMany({ _id: { $in: allIds.filter(id => !wanted.has(String(id))) }, 'holds.h': holder }, { $pull: { holds: { h: holder } } });
  const until = new Date(now.getTime() + HOLD_SECONDS * 1000);
  const mine = { $gt: [activeHolds(now, [{ $eq: ['$$this.h', holder] }]), 0] };
  const held = [];
  for (const _id of allIds.filter(id => wanted.has(String(id)))) {
    const res = await col.updateOne({
      _id, is_open: true,
      $expr: { $and: [
        hasFreeSeat(holder, now),
        // ha már várnak a sorban, a felszabaduló hely az övék; a meglévő foglalás ettől még hosszabbítható
        { $or: [mine, { $lte: [{ $ifNull: ['$queue_count', 0] }, 0] }] },
        { $or: [mine, { $lt: [activeHolds(now, [{ $eq: ['$$this.ip', ip] }]), HOLDS_PER_IP] }] },
      ] },
    }, [{ $set: { holds: { $concatArrays: [
      { $filter: { input: { $ifNull: ['$holds', []] }, cond: { $and: [{ $gt: ['$$this.until', now] }, { $ne: ['$$this.h', holder] }] } } },
      [{ h: holder, ip, until }],
    ] } } }]);
    if (res.modifiedCount) held.push(String(_id));
  }
  return held;
}
