// Napi hibaösszesítő (2026-11-30, a felhasználó kérése): reggel egy levél a tulajdonosnak (ERROR_DIGEST_TO), ha az előző
// összesítő óta új szerverhiba jött (system_errors). Forrásonként csoportosítva (hány darab, mikor először / utoljára,
// egy példa), hogy ne a Rendszer oldalt kelljen figyelni. Ha nincs új hiba, nem megy levél. Az időzítő:
// /api/cron/hibak (vercel.json). Állapot: settings.error_digest (az utolsó összesítő ideje).
import { escapeHtml, mailLayout, mailButton } from './mailLayout.js';

export const DIGEST_STATE = 'error_digest';
const DAY = 24 * 3600 * 1000;

// Határidős emlékeztetők (2026-12-01, a felhasználó kérése): a Facebook-posztok (Hírek) hozzáférése (Meta token) lejár;
// előtte újra kell engedélyezni. A lejárat előtt REMIND_DAYS nappal kezd szólni, hetente egyszer (akkor is, ha nem volt
// hiba). A dátum felülírható: META_ACCESS_EXPIRES (ÉÉÉÉ-HH-NN).
export const META_ACCESS_EXPIRES_DEFAULT = '2027-02-26';
const REMIND_DAYS = 56; // kb. január elejétől
const REMIND_EVERY = 7 * DAY;

export function dueReminders(now, st, env = process.env) {
  const out = [];
  const exp = new Date(`${env.META_ACCESS_EXPIRES || META_ACCESS_EXPIRES_DEFAULT}T00:00:00+01:00`);
  const left = Math.ceil((exp.getTime() - now.getTime()) / DAY);
  const last = st?.metaRemindedAt ? new Date(st.metaRemindedAt).getTime() : 0;
  if (!Number.isNaN(left) && left <= REMIND_DAYS && now.getTime() - last >= REMIND_EVERY) {
    out.push({
      key: 'meta',
      text: left > 0
        ? `A Facebook-posztok (a weboldal Hírek része) hozzáférése ${left} nap múlva lejár (${exp.toLocaleDateString('hu-HU', { timeZone: 'Europe/Budapest', year: 'numeric', month: 'long', day: 'numeric' })}). Előtte újra kell engedélyezni (új Meta token, és újra kikérni az oldal-tokeneket), különben a posztok eltűnnek az oldalról.`
        : 'A Facebook-posztok (a weboldal Hírek része) hozzáférése lejárt: a posztok nem jelennek meg. Újra kell engedélyezni (új Meta token, és újra kikérni az oldal-tokeneket).',
    });
  }
  return out;
}

// a hibák csoportjai az adott időpont óta (a legtöbb elöl)
export async function digestGroups(db, since) {
  return db.collection('system_errors').aggregate([
    { $match: { at: { $gt: since } } },
    { $sort: { at: 1 } },
    { $group: { _id: '$source', count: { $sum: 1 }, first: { $first: '$at' }, last: { $last: '$at' }, example: { $last: '$message' } } },
    { $sort: { count: -1 } },
    { $limit: 30 },
  ]).toArray();
}

const hu = (d) => new Date(d).toLocaleString('hu-HU', { timeZone: 'Europe/Budapest', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' });

export function digestMail(groups, { since, link, reminders = [] }) {
  const total = groups.reduce((n, g) => n + g.count, 0);
  const subject = total ? `Tavern: ${total} új szerverhiba (${hu(since)} óta)${reminders.length ? ' + emlékeztető' : ''}` : 'Tavern: emlékeztető';
  const remText = reminders.length ? `Emlékeztető:\n${reminders.map(r => `• ${r.text}`).join('\n')}\n\n` : '';
  const remHtml = reminders.length ? `<div style="margin:0 0 18px;padding:12px 14px;border-left:3px solid #E5B15D;background:#211a1b;border-radius:6px"><b style="color:#E5B15D">Emlékeztető</b>${reminders.map(r => `<p style="margin:6px 0 0">${escapeHtml(r.text)}</p>`).join('')}</div>` : '';
  const lines = groups.map(g => `• ${g._id} – ${g.count} db (${hu(g.first)}${g.count > 1 ? ` … ${hu(g.last)}` : ''})\n  ${String(g.example || '').slice(0, 200)}`);
  const errText = total ? `Az előző összesítő óta ${total} új szerverhiba jött:\n\n${lines.join('\n\n')}\n\nA részletek a Rendszer oldalon (Továbbiak › Rendszer).${link ? `\n${link}` : ''}\n\n` : '';
  const text = `Szia!\n\n${remText}${errText}Ezt a levelet a rendszer küldte (napi hibaösszesítő).`;
  const rows = groups.map(g => `<tr><td style="padding:8px 10px 8px 0;vertical-align:top;color:#E5B15D;font-weight:bold;white-space:nowrap">${g.count} ×</td><td style="padding:8px 0"><b>${escapeHtml(g._id)}</b><br><span style="color:#9a8a8c;font-size:13px">${escapeHtml(hu(g.first))}${g.count > 1 ? ` … ${escapeHtml(hu(g.last))}` : ''}</span><br><span style="font-size:13px">${escapeHtml(String(g.example || '').slice(0, 200))}</span></td></tr>`).join('');
  const errHtml = total ? `<p>Az előző összesítő (${escapeHtml(hu(since))}) óta ezek a hibák jöttek:</p><table style="border-collapse:collapse;width:100%">${rows}</table>` : '';
  const html = mailLayout(total ? `${total} új szerverhiba` : 'Emlékeztető', `${remHtml}${errHtml}${link ? mailButton(link, total ? 'Rendszer oldal' : 'Admin') : ''}<p style="color:#9a8a8c;font-size:12px">Napi hibaösszesítő, csak akkor jön, ha volt új hiba vagy esedékes emlékeztető.</p>`);
  return { subject, text, html, total };
}

// send: a levélküldő (lib/mailer.js sendMail); to: a címzett (ERROR_DIGEST_TO)
export async function runErrorDigest(db, { send, to, link = '', now = new Date() } = {}) {
  const settings = db.collection('settings');
  const st = await settings.findOne({ _id: DIGEST_STATE });
  // az első futás az elmúlt napot nézi; egy hosszabb kimaradás után legfeljebb 7 napot
  const since = new Date(Math.max(st?.lastAt ? new Date(st.lastAt).getTime() : now.getTime() - DAY, now.getTime() - 7 * DAY));
  const groups = await digestGroups(db, since);
  const reminders = dueReminders(now, st);
  if (!groups.length && !reminders.length) {
    await settings.updateOne({ _id: DIGEST_STATE }, { $set: { lastAt: now, lastSent: st?.lastSent || null } }, { upsert: true });
    return { sent: false, total: 0 };
  }
  if (!to) return { sent: false, total: groups.reduce((n, g) => n + g.count, 0), reason: 'nincs címzett (ERROR_DIGEST_TO)' };
  const mail = digestMail(groups, { since, link, reminders });
  await send({ to, subject: mail.subject, text: mail.text, html: mail.html });
  await settings.updateOne({ _id: DIGEST_STATE }, { $set: { lastAt: now, lastSent: now, ...(reminders.some(r => r.key === 'meta') && { metaRemindedAt: now }) } }, { upsert: true });
  return { sent: true, total: mail.total, groups: groups.length, reminders: reminders.length };
}
