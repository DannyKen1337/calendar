// Napi hibaösszesítő (2026-11-30, a felhasználó kérése): reggel egy levél a tulajdonosnak (ERROR_DIGEST_TO), ha az előző
// összesítő óta új szerverhiba jött (system_errors). Forrásonként csoportosítva (hány darab, mikor először / utoljára,
// egy példa), hogy ne a Rendszer oldalt kelljen figyelni. Ha nincs új hiba, nem megy levél. Az időzítő:
// /api/cron/hibak (vercel.json). Állapot: settings.error_digest (az utolsó összesítő ideje).
import { escapeHtml, mailLayout, mailButton } from './mailLayout.js';

export const DIGEST_STATE = 'error_digest';
const DAY = 24 * 3600 * 1000;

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

export function digestMail(groups, { since, link }) {
  const total = groups.reduce((n, g) => n + g.count, 0);
  const subject = `Tavern: ${total} új szerverhiba (${hu(since)} óta)`;
  const lines = groups.map(g => `• ${g._id} – ${g.count} db (${hu(g.first)}${g.count > 1 ? ` … ${hu(g.last)}` : ''})\n  ${String(g.example || '').slice(0, 200)}`);
  const text = `Szia!\n\nAz előző összesítő óta ${total} új szerverhiba jött:\n\n${lines.join('\n\n')}\n\nA részletek a Rendszer oldalon (Továbbiak › Rendszer).${link ? `\n${link}` : ''}\n\nEzt a levelet a rendszer küldte (napi hibaösszesítő).`;
  const rows = groups.map(g => `<tr><td style="padding:8px 10px 8px 0;vertical-align:top;color:#E5B15D;font-weight:bold;white-space:nowrap">${g.count} ×</td><td style="padding:8px 0"><b>${escapeHtml(g._id)}</b><br><span style="color:#9a8a8c;font-size:13px">${escapeHtml(hu(g.first))}${g.count > 1 ? ` … ${escapeHtml(hu(g.last))}` : ''}</span><br><span style="font-size:13px">${escapeHtml(String(g.example || '').slice(0, 200))}</span></td></tr>`).join('');
  const html = mailLayout(`${total} új szerverhiba`, `<p>Az előző összesítő (${escapeHtml(hu(since))}) óta ezek a hibák jöttek:</p><table style="border-collapse:collapse;width:100%">${rows}</table>${link ? mailButton(link, 'Rendszer oldal') : ''}<p style="color:#9a8a8c;font-size:12px">Napi hibaösszesítő, csak akkor jön, ha volt új hiba.</p>`);
  return { subject, text, html, total };
}

// send: a levélküldő (lib/mailer.js sendMail); to: a címzett (ERROR_DIGEST_TO)
export async function runErrorDigest(db, { send, to, link = '', now = new Date() } = {}) {
  const settings = db.collection('settings');
  const st = await settings.findOne({ _id: DIGEST_STATE });
  // az első futás az elmúlt napot nézi; egy hosszabb kimaradás után legfeljebb 7 napot
  const since = new Date(Math.max(st?.lastAt ? new Date(st.lastAt).getTime() : now.getTime() - DAY, now.getTime() - 7 * DAY));
  const groups = await digestGroups(db, since);
  if (!groups.length) {
    await settings.updateOne({ _id: DIGEST_STATE }, { $set: { lastAt: now, lastSent: st?.lastSent || null } }, { upsert: true });
    return { sent: false, total: 0 };
  }
  if (!to) return { sent: false, total: groups.reduce((n, g) => n + g.count, 0), reason: 'nincs címzett (ERROR_DIGEST_TO)' };
  const mail = digestMail(groups, { since, link });
  await send({ to, subject: mail.subject, text: mail.text, html: mail.html });
  await settings.updateOne({ _id: DIGEST_STATE }, { $set: { lastAt: now, lastSent: now } }, { upsert: true });
  return { sent: true, total: mail.total, groups: groups.length };
}
