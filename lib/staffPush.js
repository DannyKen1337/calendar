// Telefonos értesítés a szervezőknek (2026-12-01, a felhasználó kérése): új asztalfoglalási kérésnél azoknak, akik a
// bolt foglalásait kezelik (az „Asztalfoglalás” joggal), új levélnél a postafiókban azoknak, akiknek „Beérkezett
// levelek” joguk van (a tulajdonosnak mindig). Csak a feliratkozott eszközökre (Továbbiak › Fiók › értesítések,
// lib/push.js); a tesztkörnyezetben nem megy. A szöveg nem tartalmaz személyes adatot (név, e-mail), csak a teendőt.
import { ObjectId } from 'mongodb';
import { pushToUser } from '@/lib/push';
import { effectiveAccess, getGroupsMap } from '@/lib/userAccess';
import { hasFeature, canManageStore } from '@/lib/permissions';

// a jogosult, feliratkozott szervezők azonosítói (feature: a szükséges jog; store: ha a bolthoz is kötött)
export async function staffToNotify(db, { feature, store = null }) {
  const subscribed = await db.collection('push_subscriptions').distinct('userId');
  if (!subscribed.length) return [];
  const ids = subscribed.map(String).filter(id => ObjectId.isValid(id) && id.length === 24).map(id => new ObjectId(id));
  const users = await db.collection('users').find({ _id: { $in: ids }, role: { $in: ['admin', 'owner'] }, disabled: { $ne: true } }).toArray();
  const groups = await getGroupsMap(db);
  return users.filter(u => {
    const access = { role: u.role, ...effectiveAccess(u, groups) };
    return hasFeature(access, feature) && (!store || canManageStore(access, store));
  }).map(u => String(u._id));
}

// payload: { title, body, url, tag }; subject: az oldal címe (a VAPID-hez); hiba esetén nem dob
export async function pushToStaff(db, { feature, store = null, payload, subject }) {
  try {
    const ids = await staffToNotify(db, { feature, store });
    let sent = 0;
    for (const id of ids) sent += (await pushToUser(db, id, payload, { subject }).catch(() => 0)) || 0;
    return sent;
  } catch (err) {
    console.error('staff push error:', err);
    return 0;
  }
}
