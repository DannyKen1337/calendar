# Nyilvános naptár és eseményoldal

A projektjegyzet (CLAUDE.md) része: a döntések és a működés részletei ehhez a területhez. A kódot a jelzett fájlokban ellenőrizd.

## Eseményoldal, heti nézet, címek
- A heti nézet (`components/WeekCalendar.jsx`, az üres napok egy rövid sorban), az eseményoldal (`EventPageClient` + `EventPage.module.css`, telefonon alul ragadó Jelentkezem sáv) és a jelentkezési oldal (a játékonkénti színvilág marad; SVG ikonok emoji helyett, a hibák a mezőhöz kötve) 2026-11-10 óta az új kinézetű. A beágyazott naptár heti nézete is a `WeekCalendar`.

## Eseményoldal, heti nézet, címek
- Eseményoldal: schema.org `Event` jelölés a Google-nek (`lib/storeInfo.js`: a boltok címe – költözéskor itt is át kell írni), „Naptárba” gomb (`/api/export?event=<id>`, egy esemény ICS-ben; a sikeres jelentkezés után is). A különleges események és a boltok emoji-ikonjai kikerültek (a típust a felirat és a szín jelzi). A nyilvános naptár (`useCalendar({ eager: true })`) a nyilvános adatot a munkamenet-ellenőrzéssel párhuzamosan tölti.

## Eseményoldal, heti nézet, címek
- A debreceni bolt mindkét címe helyes (a tulajdonos szerint): „Kossuth utca 7” (a naptárba mentés, ICS) és „Gambrinus köz” (weboldal, Google-jelölés). Miskolc és a JátékCéh az ICS-ben is a teljes címmel szerepel.

## Nyilvános naptár (components/PublicCalendar.jsx, MonthCalendar.jsx)
- **Betöltés (2026-11-23, a felhasználó kérése):** lassú (hideg)indításnál Tavern booster lebeg csillogó fóliával, alatta váltakozó, élénkítő szöveggel (6 mp után: „ébresztjük a szervert”); amikor megjön az adat, a teteje letépődik (cikkcakkos tépésvonal), kiugranak a lapok, a csomag lecsúszik, és alóla előjön a naptár (`components/BoosterLoading.jsx` + `.module.css`, a `PublicCalendar` külső rétege; `html[data-booster-nyit]`). Csak lassú betöltésnél jön: 1,5 mp alatt meg sem jelenik (a felhasználó kérése: ne legyen kötelező); ha megjelent, az adat megérkezésekor rögtön tép (legfeljebb 400 ms visszatartás). Nem fogja el a kattintást; csökkentett mozgásnál csak elhalványul; a beágyazott (embed) nézetben nincs. Teszt: `naptar-booster`.
- **Dobókocka a booster helyett (2026-11-27, a felhasználó kérése):** a betöltő réteg megjelenéskor véletlenszerűen a booster vagy egy eldobott 3D D20 (`components/DiceRoll.jsx`, `lib/d20.js`): véletlen 1–20, 20-asnál szikraeső és „Natural 20! Kritikus siker!” (easter egg); adat érkezésekor a kocka felugrik és elhalványul (`.diceLeaving`), a naptár ugyanúgy előjön. Teszthez: `window.__TAVERN_BETOLTO__` ('kocka' / 'booster'), `window.__D20_FORCE__` (1–20).
- Kinézet: Tavern arculat (sötét `#0f0b0c`, arany `#e5b15d` csak adaton, Cinzel címek, Manrope szöveg).
- Nézetváltó: **Havi (alapból, telefonon is)** / Heti (a régi heti nézet: `CalendarView weekly`) / Lista. A választást a `tavern-naptar-nezet` localStorage kulcs őrzi.
- Havi rács: naponta legfeljebb 3 játékszínű csík (zsúfolt napon 2 + „+N további”), a különleges események előre; telefonon kompakt rács, alatta a kiválasztott nap.
- Boltváltó a fejléc alatt; első látogatáskor boltválasztó képernyő.
- A felhasználó kérése: a régi havi naptárnézet maradjon (csak új kinézettel), számok + sáv, **ne legyenek „székek”/asztal-piktogramok**.
- **Új kinézet (2026-11-10, a UI UX Pro Max szerint)** mindenkinek, a beágyazott (`embed`) kompakt nézet kivételével (`fresh` a PublicCalendar/MonthCalendar-ban, `.v2` stílusok): legalább 44 px-es gombok (gépen a rács csíkjai 24 px), a napok felirata megnevezi a játékokat, nyilakkal lépni a napok között; telefonon rövid boltnevek, nézetváltó + kereső ikon, a játékszűrő alsó lapon (ott az ICS is); üres napon „Következő esemény” gomb; az eseménysoron telítettségsáv; betöltés közben a hónap váza.

## Várólista és Google-eseményadatok (2026-12-01, a felhasználó kérése)
- **Várólista helye (2026-12-01, a felhasználó kérése):** a várólistás jelentkező látja, hányadik a sorban: a sikerképernyőn (`data-varolista-hely`), a visszaigazoló levélben („Jelenleg 2. vagy a várólistán.”), a leiratkozó oldalon (mindig a mostani hely), és a nyilvános listában sorszámmal („1. Kata”: `AttendeeNames numbered`, `data-varolista-sorszam`). A sorrend a jelentkezés ideje, ugyanaz, mint az előlépésé (`queuePosition` a `lib/attendance.js`-ben). Teszt: `varolista-hely`.
- **Előlépő levele:** a `promoteFromQueue(db, id, request)` az előlépőnek e-mailt küld (`sendPromotedMail`: „Felkerültél: <esemény>”, időpont, az eseményoldal linkje, leiratkozó link; `registrations.promotedMailAt`). Leiratkozásnál, jelentkező törlésénél és létszámemelésnél (egy eseménynél és a sorozatnál is). Teszt: `varolista-level`.
- **Google (Search Console):** az eseményoldal `Event` jelölésében (`eventJsonLd` a `lib/storeInfo.js`-ben) `endDate` (a kezdés + `EVENT_DEFAULT_HOURS` = 4 óra, de legkésőbb 21:00, a boltok zárása: `STORES_CLOSE_AT`; ha nincs `endDate`), `image` (az esemény képe, különben a játék logója), `description` (különben összerakott szöveg), `performer` (a bolt), `offers` (a jelentkezés linkje, `InStock` / `SoldOut`; ár nélkül, mert az eseményeknek nincs ár mezője). Teszt: `naptar-esemeny`.
