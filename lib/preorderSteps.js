// Hol tart egy előrendelés: fizetésre vár → átvételre vár → átadva (az admin listája: components/PreorderOrders.jsx)
export const ORDER_STEPS = {
  pay: { one: 'Fizetésre vár', many: 'Fizetésre vár' },
  hand: { one: 'Átvételre vár', many: 'Átvételre vár' },
  done: { one: 'Átadva', many: 'Átadva' },
};
export const orderStep = (o) => (o.handedOverAt ? 'done' : o.paidAt ? 'hand' : 'pay');

// A vásárló az átadás után módosította a jelentkezését (pl. más darabszám)
export const changedAfterHandover = (o) => !!(o.handedOverAt && o.updatedAt && new Date(o.updatedAt) > new Date(o.handedOverAt));

// A lista sorai: az átadottak alul, a többi sorrendje marad (leadás szerint); keresés névre, termékre, telefonra, e-mailre
export function shownOrders(orders, { step = 'all', query = '', productName = null } = {}) {
  const q = query.trim().toLowerCase();
  const digits = q.replace(/\D/g, '');
  return orders
    .filter(o => step === 'all' || orderStep(o) === step)
    .filter(o => !q || `${o.name} ${o.email || ''} ${productName?.(o) || ''}`.toLowerCase().includes(q) || (digits.length >= 3 && String(o.phone || '').replace(/\D/g, '').includes(digits)))
    .sort((a, b) => (a.handedOverAt ? 1 : 0) - (b.handedOverAt ? 1 : 0));
}
