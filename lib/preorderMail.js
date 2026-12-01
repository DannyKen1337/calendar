// Az előrendelő visszaigazoló levele. „Megveszem most” esetén (checkoutUrl) köszönő levél a fizetési linkkel,
// hogy a vásárló később is befejezhesse a fizetést; különben a szokásos visszaigazolás.
import { escapeHtml, mailLayout, mailButton } from './mailer.js';

export function preorderMail({ name, items, checkoutUrl = null }) {
  const list = items.map(i => `<li><b>${escapeHtml(i.name)}</b> (${escapeHtml(i.category)}${i.stores ? `, átvétel: ${escapeHtml(i.stores)}` : ''}) – ${i.quantity} db</li>`).join('');
  // lemondó link termékenként (2026-12-01): a vásárló maga mondhatja le, ha meggondolta magát (lib/preorderCancel.js)
  const withCancel = items.filter(i => i.cancelUrl);
  const cancel = withCancel.length ? `
        <p style="color:#9a8a8c;font-size:14px">Ha meggondoltad magad, itt lemondhatod, így a darab másnak marad:<br>${withCancel.map(i => `<a href="${escapeHtml(i.cancelUrl)}" style="color:#E5B15D">${withCancel.length > 1 ? `${escapeHtml(i.name)} lemondása` : 'Előrendelés lemondása'}</a>`).join('<br>')}</p>` : '';
  if (checkoutUrl) {
    return {
      subject: 'Köszönjük, hogy feliratkoztál! – Tavern',
      html: mailLayout('Köszönjük, hogy feliratkoztál!', `
        <p>Kedves ${escapeHtml(name)}!</p>
        <p>Köszönjük, hogy feliratkoztál az alábbi termékre:</p>
        <ul>${list}</ul>
        <p>A fizetés a Stripe biztonságos oldalán történik. Ha még nem fizettél, itt folytathatod:</p>
        ${mailButton(checkoutUrl, 'Fizetés')}
        <p>Amikor a termék megérkezik, a megadott elérhetőségeiden keresünk.</p>${cancel}
      `),
    };
  }
  return {
    subject: 'Előrendelésed visszaigazolása – Tavern',
    html: mailLayout('Előrendelés visszaigazolása', `
      <p>Kedves ${escapeHtml(name)}!</p>
      <p>Megkaptuk az előrendelésedet az alábbi termékekre:</p>
      <ul>${list}</ul>
      <p>Amikor a termék megérkezik, a megadott elérhetőségeiden keresünk.</p>${cancel}
    `),
  };
}
