import { headers } from 'next/headers';
import { displayFont, textFont } from '@/weblap/lib/fonts';
import TestBadge from '@/components/TestBadge';

// A Tavern „nem található” oldala minden ismeretlen címen (és a rejtett adminnál kapu nélkül: proxy.js
// /_nem-talalhato). Az oldalnak két gyökér-layoutja van (app/(naptar), app/(weblap)), ezért ez a teljes HTML-t adja
// (next.config.ts experimental.globalNotFound). A headers() miatt kérésenként készül: így a scriptjei megkapják a CSP
// nonce-át (proxy.js); az előre legyártott 404-es oldal scriptjeit a böngésző letiltotta (CSP-jelentések).
export const metadata = {
  title: 'Nem található – Tavern',
  description: 'Ezt az oldalt nem találjuk. Nézd meg a naptárat, az előrendeléseket vagy a főoldalt.',
};

const CSS = `
:root { color-scheme: dark; }
* { box-sizing: border-box; }
body { margin: 0; min-height: 100vh; min-height: 100svh; display: grid; place-items: center; padding: 32px 16px; background: radial-gradient(120% 80% at 50% 0%, #2a211b 0%, #0f0b0c 60%); color: #f3ece3; font-family: var(--f-text), system-ui, sans-serif; }
main { width: 100%; max-width: 560px; text-align: center; }
.kod { margin: 0; font-family: var(--f-display), Georgia, serif; font-weight: 700; font-size: clamp(5rem, 22vw, 9rem); line-height: 1; letter-spacing: 0.04em; color: #e5b15d; text-shadow: 0 6px 30px rgba(229, 177, 93, 0.25); }
h1 { margin: 12px 0 10px; font-family: var(--f-display), Georgia, serif; font-weight: 700; font-size: clamp(1.4rem, 5vw, 2rem); letter-spacing: 0.02em; text-transform: uppercase; }
p { margin: 0 auto 28px; max-width: 440px; color: #baaaac; font-size: 1.0625rem; line-height: 1.55; }
nav { display: flex; flex-wrap: wrap; justify-content: center; gap: 12px; }
a { display: inline-flex; align-items: center; justify-content: center; min-height: 48px; padding: 0 22px; border-radius: 999px; font-weight: 700; text-decoration: none; transition: transform 140ms ease, background-color 160ms ease, border-color 160ms ease; }
a:active { transform: scale(0.97); }
.fo { background: #e5b15d; color: #0f0b0c; }
.fo:hover { background: #f0c57d; }
.mas { border: 1px solid rgba(229, 177, 93, 0.45); color: #f3ece3; }
.mas:hover { border-color: #e5b15d; background: rgba(229, 177, 93, 0.08); }
a:focus-visible { outline: 2px solid #e5b15d; outline-offset: 3px; }
@media (max-width: 420px) { nav { flex-direction: column; } a { width: 100%; } }
@media (prefers-reduced-motion: reduce) { a { transition: none; } }
`;

export default async function GlobalNotFound() {
  await headers(); // kérésenként készül (CSP nonce)
  return (
    <html lang="hu" className={`${displayFont.variable} ${textFont.variable}`}>
      <body>
        <style dangerouslySetInnerHTML={{ __html: CSS }} />
        <main data-nem-talalhato>
          <p className="kod" aria-hidden="true">404</p>
          <h1>Ezt az oldalt nem találjuk</h1>
          <p>Lehet, hogy elköltözött, vagy elírás van a címben. Innen biztosan továbbjutsz:</p>
          {/* sima linkek: a 404-es oldal a layoutokon kívül van, innen teljes oldalbetöltéssel megyünk tovább */}
          {/* eslint-disable @next/next/no-html-link-for-pages */}
          <nav aria-label="Tovább">
            <a className="fo" href="/naptar">Naptár</a>
            <a className="mas" href="/elorendeles">Előrendelés</a>
            <a className="mas" href="/">Főoldal</a>
          </nav>
          {/* eslint-enable @next/next/no-html-link-for-pages */}
        </main>
        <TestBadge />
      </body>
    </html>
  );
}
