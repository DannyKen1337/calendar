// A hírek kiemelésének időtartama (weblap admin): a kiemelt hír / poszt a megadott ideig áll elöl (a Hírek blokkban a
// nagy helyen), utána magától visszaáll a sorrend (a legújabb elöl). pinnedUntil: Date | null (null: amíg le nem veszik).
export const PIN_OPTIONS = [
  { days: 1, label: '1 nap' },
  { days: 3, label: '3 nap' },
  { days: 7, label: '1 hét' },
  { days: 14, label: '2 hét' },
  { days: 30, label: '1 hónap' },
  { days: 0, label: 'Amíg le nem veszem' },
];
export const DEFAULT_PIN_DAYS = 7;
const DAY = 86400000;

// a beküldött érték: csak a felsorolt napok egyike, különben az alapérték
export function parsePinDays(value) {
  const n = Number(value);
  return PIN_OPTIONS.some(o => o.days === n) && String(value ?? '').trim() !== '' ? n : DEFAULT_PIN_DAYS;
}

export const pinUntil = (days, now = new Date()) => (days > 0 ? new Date(now.getTime() + days * DAY) : null);

// él-e még a kiemelés
export function isPinActive(doc, now = new Date()) {
  if (!doc?.pinned) return false;
  if (!doc.pinnedUntil) return true;
  const until = new Date(doc.pinnedUntil);
  return !Number.isNaN(until.getTime()) && until > now;
}

// „dec. 5. 14:30-ig” (budapesti idő); null: „amíg le nem veszed”
export function pinLabel(until) {
  if (!until) return 'amíg le nem veszed';
  const d = new Date(until);
  const day = d.toLocaleDateString('hu-HU', { timeZone: 'Europe/Budapest', month: 'short', day: 'numeric' });
  const time = d.toLocaleTimeString('hu-HU', { timeZone: 'Europe/Budapest', hour: '2-digit', minute: '2-digit' });
  return `${day} ${time}-ig`;
}
