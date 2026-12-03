// Önálló HTML, külső stílus és script nélkül, hogy internet nélkül is hiánytalan legyen. Az üres href ugyanazt a címet tölti újra.
export const OFFLINE_HTML = `<!doctype html>
<html lang="hu">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#0f0b0c">
<title>Nincs internet – Tavern</title>
<style>
:root { color-scheme: dark; }
* { box-sizing: border-box; }
body { margin: 0; min-height: 100vh; min-height: 100svh; display: grid; place-items: center; padding: 32px 16px; background: radial-gradient(120% 80% at 50% 0%, #2a211b 0%, #0f0b0c 60%); color: #f3ece3; font: 17px/1.55 Manrope, system-ui, sans-serif; }
main { width: 100%; max-width: 440px; text-align: center; }
img { display: block; width: 112px; height: 112px; margin: 0 auto 24px; border-radius: 26px; }
h1 { margin: 0 0 12px; font: 700 28px/1.2 Cinzel, Georgia, serif; color: #e5b15d; }
p { margin: 0 0 28px; color: #cbbdb8; }
nav { display: flex; flex-wrap: wrap; justify-content: center; gap: 12px; }
a { display: inline-flex; align-items: center; justify-content: center; min-height: 48px; padding: 0 26px; border: 1px solid rgba(229, 177, 93, 0.45); border-radius: 999px; color: #f3ece3; font-weight: 700; text-decoration: none; }
a.fo { border-color: #e5b15d; background: #e5b15d; color: #0f0b0c; }
a:active { transform: scale(0.97); }
a:focus-visible { outline: 2px solid #e5b15d; outline-offset: 3px; }
</style>
</head>
<body>
<main data-nincs-internet>
<img src="/tavern-icon-192.png" alt="" width="112" height="112">
<h1>Nincs internet</h1>
<p>Ezt az oldalt most nem tudjuk betölteni. Amit korábban már megnyitottál, például a naptárat, internet nélkül is megnézheted.</p>
<nav><a class="fo" href="">Újra</a><a href="/naptar">Naptár</a></nav>
</main>
</body>
</html>
`;
