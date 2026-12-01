// Telefonos riasztás a tulajdonosnak rendszerhibánál (2026-12-01, a felhasználó kérése: „ha nagy baj van vagy rendszerhiba”).
// A lib/systemLog.js logSystemError minden naplózott szerverhibánál hívja (az időzített feladatok – mentés, takarítás,
// szinkron, hibaösszesítő – hibája is ide fut: recordRun → cron:<feladat>). Hogy ne legyen zaj: ugyanarról a forrásról
// legfeljebb ALERT_EVERY_MS-enként egy riasztás (rate_limits), a böngészők CSP-jelentései kimaradnak (a postafiók átmeneti
// időtúllépése eleve csak a 3. egymás utáninál naplózódik). Csak a tulajdonos feliratkozott eszközeire (Továbbiak › Fiók ›
// Telefonos értesítés). A szövegben csak a hiba forrása és rövid oka van. A napi hibaösszesítő levél ettől függetlenül megy.
import { pushToUser } from './push.js';

export const ALERT_EVERY_MS = 6 * 3600 * 1000;
const SKIP = new Set(['csp']);

export async function alertOwner(db, source, error, { appUrl = process.env.APP_URL || 'https://www.tavern.hu', send } = {}) {
  try {
    const src = String(source || '').slice(0, 80);
    if (!src || SKIP.has(src)) return 0;
    const key = `owner-alert:${src}`;
    const rl = db.collection('rate_limits');
    if (await rl.findOne({ key, at: { $gte: new Date(Date.now() - ALERT_EVERY_MS) } })) return 0;
    await rl.insertOne({ key, at: new Date() });
    const owners = await db.collection('users').find({ role: 'owner', disabled: { $ne: true } }, { projection: { _id: 1 } }).toArray();
    const msg = String(error?.message || error || '').replace(/\s+/g, ' ').trim().slice(0, 110);
    const title = src.startsWith('cron:') ? `Nem futott le: ${src.slice(5)}` : `Rendszerhiba: ${src}`;
    let sent = 0;
    for (const o of owners) {
      sent += (await pushToUser(db, String(o._id), { title, body: msg || 'Részletek a Rendszer oldalon.', url: '/admin/rendszer', tag: `hiba-${src}` }, { subject: appUrl, ...(send && { send }) }).catch(() => 0)) || 0;
    }
    return sent;
  } catch {
    return 0; // a riasztás hibája nem akadályozhat semmit
  }
}
