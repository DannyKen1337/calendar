// Sima szöveges változat a HTML-levelekhez (2026-12-01): a csak HTML-ből álló levelet a levelezők gyakrabban teszik a Spam /
// Promóciók mappába (egy vásárló nem találta az előrendelés visszaigazolását). A sendMail (lib/mailer.js) minden levélhez
// elkészíti, ha a hívó nem adott meg sajátot. A linkek „szöveg (cím)” formában maradnak meg. Függőség nélkül.
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", apos: "'", nbsp: ' ' };

export function htmlToText(html) {
  let s = String(html || '');
  s = s.replace(/<(style|script|head)[\s\S]*?<\/\1>/gi, '');
  s = s.replace(/<a\b[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, (_, href, label) => {
    const text = label.replace(/<[^>]+>/g, '').trim();
    return href && !href.startsWith('mailto:') && text !== href ? `${text} (${href})` : text || href;
  });
  s = s.replace(/<br\s*\/?>/gi, '\n');
  s = s.replace(/<li\b[^>]*>/gi, '\n- ');
  s = s.replace(/<\/(p|h[1-6]|ul|ol|table)>/gi, '\n\n');
  s = s.replace(/<\/(div|li|tr)>/gi, '\n');
  s = s.replace(/<[^>]+>/g, '');
  s = s.replace(/&(#39|[a-z]+);/gi, (m, e) => ENTITIES[e.toLowerCase()] ?? m).replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
  return s.split('\n').map(l => l.replace(/[ \t]+/g, ' ').trim()).join('\n').replace(/\n{3,}/g, '\n\n').trim();
}
