# Asztalfoglalás és napi telítettség

A projektjegyzet (CLAUDE.md) része: a döntések és a működés részletei ehhez a területhez. A kódot a jelzett fájlokban ellenőrizd.

## Napi telítettség modul (lib/occupancy.js)
- Boltonként egy napi férőhely (a tulajdonos egyszer állítja be). A nap foglaltsága = a nap eseményeinek jelentkezői + kézi helyfoglalások (`store_bookings`: store, date, from, to, seats, label).
- **Élesben alapból kikapcsolva** (`settings.global_settings.occupancy.enabled`): ilyenkor csak a tulajdonos látja. Bekapcsolva a szervezők is látják/kezelik a saját boltjaikban (`/admin/telitettseg`, gomb a régi admin oldalsávjában). A „nyilvános naptárban is” pipa (`occupancy.public`) mutatja a nyilvános oldalon (név nélküli összegekkel).
- Műveletek: `SET_OCCUPANCY` (tulajdonos), `SAVE_BOOKING`, `DELETE_BOOKING` (app/api/actions/route.js); adat: `admin-data` (occupancy, bookings), `public-data` (occupancy: capacity + booked).
- Nyitott kérdés: most a jelentkezők száma számít; ha a verseny teljes létszáma kellene, `eventSeats()`-et kell átírni.
- **Közösségi esemény** (2026-11-11, pl. Pokeween): `eventType: 'community'` + `reservedSeats` (1–500, kötelező; `lib/eventTypes.js`, ellenőrzés: `applyCommunity` az `app/api/actions/route.js`-ben). Jelentkezés nincs rá (kötetlen létszám), a lefoglalt helyek azonnal beleszámítanak a telítettségbe (`eventSeats`). A nyilvános adatból a `reservedSeats` kimarad (public-data, `getPublicEvent`); a nyilvános telítettséghez csak a napi összeg megy ki (`occupancy.reserved`, `publicReservedSeats`). A nyilvános naptárban név és leírás látszik (világító kerettel), az adminban „N hely lefoglalva”.

## Asztalfoglalás: szerkeszthető levél, egységes aláírás (2026-11-30, a felhasználó kérése)
- Az Elfogadás / Elutasítás / Lemondás gomb előre megírt, szerkeszthető levelet nyit élő előnézettel (`components/TableBookingMailModal.jsx`; az alapszöveg: `defaultDecisionMail` a `lib/tableBookingMail.js`-ben; formázás: `arrivalMail` a `lib/arrivalMail.js`-ben); a „… és küldés” dönt és elküldi (`TABLE_BOOKING_DECIDE` `mail: { subject, body }`, ellenőrzés: `sanitizeArrival`; levél nélkül az alapszöveg megy). A feladónév „<név> – Tavern”, a levél a foglaláshoz mentve (`decisionMail`: subject, body, by, at), a kártyán lenyitható. A régi megerősítő buborék (Popconfirm) helyett ez az ablak a megerősítés. Teszt: `asztalfoglalas-valasz`.
- **Aláírás mindenhol, ahol valaki a saját nevében ír** (`lib/mailSignature.js`, `signatureText`): „Üdv:” / a küldő neve (teljes név, ha van) / „Tavern”. Használja: válasz a beérkezett levélre (`lib/inboxReply.js`), üzenet a jelentkezőnek / előrendelőnek (`lib/messages.js`), levél a szervezőknek (`app/api/staff-mail`), „Megérkezett” értesítő alapszövege (`defaultArrivalBody` signer; az `admin-preorders` GET `me`), asztalfoglalás levele. Az automatikus levelek (visszaigazolások) nincsenek aláírva személlyel.

## Asztalfoglalás (lib/tableBookings.js)
- Nyilvános oldal: `/asztalfoglalas` (`?bolt=debrecen` előre választ, `?embed=1` a weboldal ablakába beépítve, nagy fejléc nélkül), kérés: `POST /api/table-bookings`, gyűjtemény: `table_bookings` (pending → accepted/rejected, accepted → cancelled). Ellenőrzés a boltok nyitvatartása szerint (`lib/storeHours.js`).
- A látogató megadja a maximális létszámot (`maxPeople`); elfogadáskor ez a helyek számának alapértéke, a szervező átírhatja.
- Jog: `tableBookings` (FEATURES, „Asztalfoglalás” csoport); a szervező a saját boltjaiban dönt az admin Foglalások fülön (`components/TableBookingAdmin.jsx`, művelet: `TABLE_BOOKING_DECIDE`). Elérhetőséget csak ők látnak.
- Elfogadáskor `store_bookings` sor is készül `tableBookingId` mezővel: ez látszik az admin listában (kikapcsolt telítettség modulnál is), név nélkül a nyilvános havi naptárban (a heti nézetben még nem), és beleszámít a napi telítettségbe. E-mail csak beállított Resend esetén megy. A heti takarítás két hónap után törli a kéréseket.
