"use client";
import { useCallback, useState } from 'react';
import { Field, ErrorSummary, SubmitButton, Success, ICONS } from '@/components/FormKit';
import useLiveRefresh from '@/lib/useLiveRefresh';
import useSeatHold, { useCountdown } from '@/lib/useSeatHold';
import { groupEvents, choiceError, formatFt, PRERELEASE_CITIES } from '@/lib/prerelease';
import s from './PrereleasePage.module.css';

// Pokémon prerelease jelentkezés (www.tavern.hu/pokemon/prerelease-<város>; lib/prerelease.js, app/api/prerelease).
// Kinézet (2026-12-02, UI UX Pro Max + taste skill): a dátumok a főszereplők, nagy „jegyeken”; a férőhely kis kártyákból áll
// (egy kártya = egy hely); a szabályt az üres helyek mutatják, amelyeket a választott dátumok töltenek ki. Sima, egyszínű
// felületek, nincs színátmenet és árnyék. A létszámok és a nevek 3 mp-enként frissülnek; a kijelölt dátumok helyét a szerver
// 1 percig fenntartja (lib/seatHolds.js), gépelés közben meghosszabbítja. Két nyelven: a magyar a fő szöveg, alatta kisebben az angol.
const PRIVACY_URL = process.env.NEXT_PUBLIC_PRIVACY_URL || '/adatkezeles';
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const REG_FIELDS = ['lastName', 'firstName', 'email', 'city'];
const LABELS = { lastName: 'Vezetéknév / Last name', firstName: 'Keresztnév / First name', email: 'E-mail', city: 'Város / City', code: 'Lemondó kód / Cancellation code', events: 'Időpont / Date' };
const MSG = {
  lastName: 'Add meg a vezetékneved. / Please enter your last name.',
  firstName: 'Add meg a keresztneved. / Please enter your first name.',
  city: 'Add meg a városod. / Please enter your city.',
  email: 'Érvényes e-mail címet adj meg. / Please enter a valid email.',
  code: 'Add meg a lemondó kódot. / Please enter your cancellation code.',
};
const NETWORK = 'Hálózati hiba. Ellenőrizd az internetkapcsolatot. / Network error. Please check your connection.';
const check = (f, v) => (f === 'email' ? (EMAIL.test(v.trim()) ? '' : MSG.email) : (v.trim() ? '' : MSG[f]));
const SEATS_SHOWN = 40; // ennyi helyig egy kis kártya = egy hely, fölötte csak a szám

const part = (date, lang, opts) => { const d = new Date(date); return isNaN(d.getTime()) ? '' : d.toLocaleDateString(lang, opts); };
const dayNo = (d) => part(d, 'en-GB', { day: 'numeric' });
const monthHu = (d) => part(d, 'hu-HU', { month: 'long' });
const weekdayHu = (d) => part(d, 'hu-HU', { weekday: 'long' });
const longEn = (d) => part(d, 'en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
const longHu = (d) => `${monthHu(d)} ${dayNo(d)}., ${weekdayHu(d)}`;
const timeOf = (d) => String(d || '').slice(11, 16);

// magyar szöveg, alatta kisebben az angol
const Bi = ({ hu, en }) => <>{hu}<span lang="en" className={s.en}>{en}</span></>;

function Seats({ taken, held, max }) {
  if (!max || max > SEATS_SHOWN) return null;
  return <span className={s.seats} aria-hidden="true" data-helyek>{Array.from({ length: max }, (_, i) => <i key={i} className={i < taken ? s.taken : i < taken + held ? s.held : undefined} />)}</span>;
}

// Egy dátum: az egész jegy kattintható
function Ticket({ e, checked, mine, onToggle, disabled, registering }) {
  const held = Math.max(0, (e.held || 0) - (mine ? 1 : 0)); // mások által épp tartott helyek
  const free = Math.max(0, e.max_players - e.current_players - held);
  let state = null;
  if (!e.is_open) state = registering ? ['A jelentkezés lezárult', 'Registration closed'] : ['Lezárva, már nem lehet leiratkozni', 'Closed, you can no longer unregister'];
  else if (registering && free > 0) state = [`${free} szabad hely, összesen ${e.max_players}`, `${free} of ${e.max_players} places left`];
  else if (registering && e.current_players < e.max_players) state = ['Az utolsó helyeket épp foglalják', 'The last places are being booked right now'];
  else if (registering) state = e.queue_count ? [`Betelt, ${e.queue_count} fő van a várólistán`, `Full, ${e.queue_count} on the waitlist`] : ['Betelt, várólistára kerülsz', 'Full, you will join the waitlist'];
  return (
    <label className={`${s.ticket} ${checked ? s.on : ''} ${disabled ? s.off : ''}`} data-idopont={e.id}>
      <input id={`idopont-${e.id}`} type="checkbox" className={s.hidden} checked={checked} disabled={disabled} onChange={onToggle} />
      <span className={s.date}>
        <span className={s.month}>{monthHu(e.date)}</span>
        <span className={s.day}>{dayNo(e.date)}</span>
        <span className={s.weekday}>{weekdayHu(e.date)}</span>
      </span>
      <span className={s.info}>
        <span className={s.nameRow}><b className={s.name}>{e.name}</b>{e.price && <b className={s.price} data-ar>{formatFt(e.price)}</b>}</span>
        <span className={s.place}><b>{timeOf(e.date)}</b> {e.storeName}{e.address ? ', ' : ''}{e.address && <span>{e.address}</span>}</span>
        <span lang="en" className={s.en}>{longEn(e.date)}</span>
        {registering && e.is_open && <Seats taken={e.current_players} held={held} max={e.max_players} />}
        {state && <span className={s.state}><Bi hu={state[0]} en={state[1]} /></span>}
      </span>
      <span className={s.check} aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M5 12.5l4.2 4.2L19 7" /></svg></span>
    </label>
  );
}

// A választott dátumok: annyi üres hely, amennyi időpontot a szabály enged
function Picks({ events, max, onRemove }) {
  const empty = max > 0 && max <= 4 ? Math.max(0, max - events.length) : (events.length ? 0 : 1);
  return (
    <div className={s.picks}>
      <h2 className={s.h2}>
        <span><Bi hu="A választásod" en="Your dates" /></span>
        {max > 0 && <span className={s.counter} data-szamlalo>{events.length}/{max}</span>}
      </h2>
      <ul className={s.slots}>
        {events.map(e => (
          <li key={e.id}>
            <button type="button" className={s.slotOn} onClick={() => onRemove(e)} aria-label={`Mégsem / Remove: ${longHu(e.date)}`} data-valasztott={e.id}>
              <b>{dayNo(e.date)}</b><span>{monthHu(e.date)}<br />{timeOf(e.date)}</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17" /></svg>
            </button>
          </li>
        ))}
        {Array.from({ length: empty }, (_, i) => <li key={`ures-${i}`} className={s.slotEmpty}><Bi hu="Válassz dátumot" en="Pick a date" /></li>)}
      </ul>
    </div>
  );
}

// Mennyi ideig tartjuk még a helyet (másodpercenként újrarajzolja csak magát)
function HoldTimer({ until, full, onExpire }) {
  const left = useCountdown(until, onExpire);
  if (!left) return null;
  return (
    <p className={s.hold} data-helytartas={left}>
      <span><Bi hu={full ? 'A helyed lefoglaltuk, amíg kitöltöd.' : 'A szabad helyeidet lefoglaltuk, amíg kitöltöd.'} en="Your place is held while you fill this in." /></span>
      <b>{Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}</b>
    </p>
  );
}

// Az eredmény kerete: siker pipával, vagy (amíg meg nem erősítette) csak a lista
const ResultBox = ({ plain, title, waiting, children }) => (plain ? <div>{children}</div> : <Success title={title} waiting={waiting}>{children}</Success>);

export default function PrereleasePage({ city, events: firstEvents = [], settings: firstSettings, maintenance = false, loadError = false }) {
  const [live, setLive] = useState(null); // a friss adat (GET /api/prerelease), amíg nincs, a szerver első adata
  const events = live?.events || firstEvents;
  const settings = live?.settings || firstSettings;
  const { hold, request: requestHold, keep, clear: clearHold, id: holderId } = useSeatHold(city);
  const [tab, setTab] = useState('register');
  const [values, setValues] = useState({ lastName: '', firstName: '', email: '', city: '', code: '', website: '' });
  const [touched, setTouched] = useState({});
  const [picked, setPicked] = useState([]);
  const [tries, setTries] = useState(0);
  const [serverErr, setServerErr] = useState({});
  const [formError, setFormError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);

  const refresh = useCallback(async (fresh = false) => {
    const res = await fetch(`/api/prerelease?place=${city}${fresh ? `&friss=${Date.now()}` : ''}`);
    const data = await res.json().catch(() => null);
    if (res.ok && data?.settings) setLive(data);
  }, [city]);
  useLiveRefresh(refresh, 3000, !maintenance && !loadError);

  const cityName = PRERELEASE_CITIES[city].name;
  const first = events[0], last = events[events.length - 1];
  const sameDay = first && first.date.slice(0, 10) === last.date.slice(0, 10);
  const shell = (content) => (
    <main className={s.page} data-prerelease>
      <div className={s.wrap}>
        <header className={s.hero}>
          <div>
            <h1 className={s.title}>Pokémon prerelease <span>{cityName}</span></h1>
            <p className={s.lead}><Bi hu="Nyisd ki elsőként az új szettet!" en="Open the new set first!" /></p>
            {first && (
              <p className={s.facts}>
                {events.length} időpont, {sameDay ? longHu(first.date) : `${monthHu(first.date)} ${dayNo(first.date)}. és ${monthHu(last.date)} ${dayNo(last.date)}. között`}
                <span lang="en" className={s.en}>{events.length} {events.length === 1 ? 'date' : 'dates'}, {sameDay ? longEn(first.date) : `${longEn(first.date)} to ${longEn(last.date)}`}</span>
              </p>
            )}
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className={s.logo} src="/jatekok/pokemon.png" alt="Pokémon" width={320} height={164} />
        </header>
        {content}
        <nav className={s.foot} aria-label="Tovább / More">
          <a href="/naptar"><Bi hu="Eseménynaptár" en="Event calendar" /></a>
        </nav>
      </div>
    </main>
  );
  if (maintenance || loadError) {
    return shell(<p className={s.message}>{maintenance
      ? <Bi hu="A jelentkezés átmenetileg nem elérhető. Nézz vissza később!" en="Registration is temporarily unavailable. Please check back later." />
      : <Bi hu="Az oldal most nem tölthető be. Próbáld újra pár perc múlva." en="The page could not be loaded. Please try again in a few minutes." />}</p>);
  }
  if (!settings.open) {
    return shell(<p className={s.message} data-kikapcsolva><Bi hu="A prerelease jelentkezés most nincs nyitva. Nézz vissza később!" en="Prerelease registration is not open right now. Please check back later." /></p>);
  }
  if (!events.length) {
    return shell(<p className={s.message} data-nincs-prerelease><Bi hu="Most nincs meghirdetett prerelease. Amint lesz új időpont, itt jelenik meg." en="No prerelease is announced right now. New dates will appear here." /></p>);
  }

  const { maxChoices, onePerGroup } = settings;
  const groups = groupEvents(events);
  const hasGroups = groups.some(g => g.group);
  const pickedEvents = events.filter(e => picked.includes(e.id) && e.is_open);
  const registering = tab === 'register';
  // gépelés közben a tartás meghosszabbodik (legfeljebb 15 mp-enként kér újat)
  const keepHold = () => { if (registering) keep(picked); };
  const set = (f) => (ev) => { keepHold(); setValues(v => ({ ...v, [f]: ev.target.value })); if (serverErr[f]) setServerErr(x => ({ ...x, [f]: '' })); };
  const leave = (f) => () => { if (values[f]) setTouched(t => ({ ...t, [f]: true })); };
  const errorOf = (f) => serverErr[f] || ((touched[f] || tries > 0) ? check(f, values[f]) : '');
  const okOf = (f) => !!values[f].trim() && !check(f, values[f]) && !serverErr[f];
  const field = (f, icon, props) => (
    <Field id={`pre-${f}`} label={LABELS[f]} icon={ICONS[icon]} value={values[f]} onChange={set(f)} onBlur={leave(f)} error={errorOf(f)} ok={okOf(f)} {...props} />
  );
  const emailField = field('email', 'mail', { type: 'email', inputMode: 'email', maxLength: 120, autoComplete: 'email', autoCapitalize: 'none', enterKeyHint: 'next' });
  const switchTab = (t) => { if (t === tab) return; setTab(t); setTries(0); setServerErr({}); setFormError(''); setNotice(''); setPicked([]); if (hold.ids.length) requestHold([]); };

  // Kiválasztás: csoportonként egynél (ha a szabály ezt kéri) a csoport másik időpontja helyett ezt jelöli be
  const toggle = (e) => {
    setServerErr(x => ({ ...x, events: '' }));
    const others = registering && onePerGroup && e.group ? picked.filter(id => events.find(x => x.id === id)?.group !== e.group) : picked;
    const next = picked.includes(e.id) ? picked.filter(id => id !== e.id) : [...others, e.id];
    setPicked(next);
    if (registering) requestHold(next);
  };
  const limitReached = registering && maxChoices > 0 && pickedEvents.length >= maxChoices;
  const swaps = (e) => onePerGroup && e.group && pickedEvents.some(x => x.group === e.group);
  const disabledFor = (e) => !e.is_open || (limitReached && !picked.includes(e.id) && !swaps(e));

  const rule = registering && tries > 0 ? choiceError(pickedEvents, settings) : null;
  const eventsError = serverErr.events || (rule ? `${rule.hu} / ${rule.en}` : '') || (!registering && tries > 0 && !picked.length ? 'Jelöld be, melyik időpontról iratkozol le. / Please tick the date(s).' : '');
  const fields = registering ? REG_FIELDS : ['email', 'code'];
  const summary = tries > 0 ? [
    ...(eventsError ? [{ id: `idopont-${(events.find(e => !disabledFor(e)) || first).id}`, label: LABELS.events, message: eventsError }] : []),
    ...fields.filter(f => errorOf(f)).map(f => ({ id: `pre-${f}`, label: LABELS[f], message: errorOf(f) })),
  ] : [];

  const call = async (payload) => {
    const res = await fetch('/api/prerelease', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...payload, place: city }) });
    const data = await res.json().catch(() => null);
    return { ok: res.ok && data && !data.error, data };
  };
  const submit = async (ev) => {
    ev.preventDefault();
    if (busy) return;
    setTries(n => n + 1);
    setFormError(''); setNotice('');
    if (fields.some(f => check(f, values[f])) || (registering ? choiceError(pickedEvents, settings) : !picked.length)) return;
    setBusy(true);
    try {
      const { ok, data } = await call(registering
        ? { action: 'register', lastName: values.lastName, firstName: values.firstName, email: values.email, city: values.city, eventIds: pickedEvents.map(e => e.id), website: values.website, holder: holderId() }
        : { action: 'unregister', email: values.email, code: values.code, eventIds: picked });
      if (!ok) {
        const msg = data?.error || 'Most nem sikerült. Próbáld újra. / Something went wrong. Please try again.';
        if (data?.field) setServerErr(x => ({ ...x, [data.field]: msg })); else setFormError(msg);
        return;
      }
      setResult({ mode: tab, ...data });
      window.scrollTo({ top: 0 });
      clearHold(); // a jelentkezés elhasználta
      refresh(true).catch(() => {}); // a létszámok és a „Ki jön?” lista rögtön frissül
    } catch {
      setFormError(NETWORK);
    } finally {
      setBusy(false);
    }
  };
  const resend = async () => {
    setNotice(''); setFormError('');
    if (check('email', values.email)) {
      setServerErr(x => ({ ...x, email: MSG.email }));
      document.getElementById('pre-email')?.focus();
      return;
    }
    try {
      const { ok, data } = await call({ action: 'resend_code', email: values.email });
      if (ok) setNotice(data.message); else setFormError(data?.error || 'Most nem sikerült. / Something went wrong.');
    } catch {
      setFormError(NETWORK);
    }
  };

  const attendees = (
    <section className={s.people} aria-labelledby="ki-jon" data-ki-jon>
      <h2 id="ki-jon" className={s.h2}><span><Bi hu="Ki jön?" en="Who is coming?" /></span></h2>
      <div className={s.cols}>
        {events.map(e => {
          const active = e.attendees.filter(a => !a.queue);
          const queue = e.attendees.filter(a => a.queue);
          return (
            <div key={e.id} className={s.col} data-lista={e.id}>
              <h3>{monthHu(e.date)} {dayNo(e.date)}.<span>{e.name}</span></h3>
              {active.length ? <ul>{active.map((a, i) => <li key={i}>{a.name}</li>)}</ul> : <p><Bi hu="Még nincs jelentkező" en="No one yet" /></p>}
              {queue.length > 0 && <><h4><Bi hu="Várólista" en="Waitlist" /></h4><ol>{queue.map((a, i) => <li key={i} data-varolista-sorszam={i + 1}>{a.name}</li>)}</ol></>}
            </div>
          );
        })}
      </div>
    </section>
  );

  if (result) {
    const registered = result.mode === 'register';
    const toConfirm = registered && result.confirm; // a levélben lévő gombbal kell megerősíteni
    const items = result.results || [];
    return shell(
      <>
        <div className={s.done}>
          {toConfirm && (
            <div className={s.confirm} role="status" data-megerosites-kell>
              <h2><Bi hu="Még egy lépés: erősítsd meg e-mailben!" en="One more step: confirm by email!" /></h2>
              <p><Bi hu={`Elküldtük a levelet ide: ${values.email.trim()}. Nyomd meg benne a gombot ${result.minutes} percen belül, csak így biztos a helyed. Utána a jelentkezést töröljük, és a hely másé lehet. Ha nem látod, nézd meg a spam mappát is.`} en={`We sent an email to ${values.email.trim()}. Press the button in it within ${result.minutes} minutes, otherwise your registration is deleted. Check your spam folder too.`} /></p>
            </div>
          )}
          <ResultBox plain={toConfirm} title={registered ? 'Megkaptuk a jelentkezésed!' : 'Leiratkoztál'} waiting={registered && items.some(r => r.isQueue)}>
            {!toConfirm && <p lang="en" className={s.doneEn}>{registered ? 'We received your registration!' : 'You are unregistered'}</p>}
            <ul className={s.results} data-eredmeny>
              {items.map(r => {
                const date = r.date || events.find(x => x.id === r.id)?.date;
                return (
                  <li key={r.id}>
                    <b>{r.name || events.find(x => x.id === r.id)?.name}</b>
                    {date && <span>{longHu(date)}, {timeOf(date)}</span>}
                    {r.error ? <span className={s.resultErr}>{r.error}</span>
                      : !registered ? <span><Bi hu="Leiratkozva" en="Unregistered" /></span>
                        : r.isQueue ? <span data-varolista-hely><Bi hu={r.queuePosition ? `Várólista, ${r.queuePosition}. vagy a sorban` : 'Várólistán vagy'} en={r.queuePosition ? `Waitlist, number ${r.queuePosition}` : 'You are on the waitlist'} /></span>
                          : toConfirm ? <span><Bi hu={`A helyedet ${result.minutes} percig tartjuk`} en={`We hold your place for ${result.minutes} minutes`} /></span>
                            : <span><Bi hu="Biztos helyed van" en="Your place is confirmed" /></span>}
                  </li>
                );
              })}
            </ul>
          </ResultBox>
          <button type="button" className={s.again} onClick={() => { setResult(null); setTries(0); setPicked([]); setServerErr({}); }}><Bi hu="Vissza az időpontokhoz" en="Back to the dates" /></button>
        </div>
        {attendees}
      </>
    );
  }

  return shell(
    <>
      <div className={s.tabs} role="group" aria-label="Jelentkezés vagy lejelentkezés / Register or unregister" style={{ '--i': registering ? 0 : 1 }}>
        <button type="button" aria-pressed={registering} onClick={() => switchTab('register')} data-ful="register"><Bi hu="Jelentkezés" en="Register" /></button>
        <button type="button" aria-pressed={!registering} onClick={() => switchTab('unregister')} data-ful="unregister"><Bi hu="Lejelentkezés" en="Unregister" /></button>
      </div>

      <form onSubmit={submit} noValidate className={s.layout}>
        <div className={s.dates}>
          {groups.map(({ group, items }) => (
            <fieldset key={group || '-'} className={s.group} aria-describedby={eventsError ? 'idopont-hiba' : undefined}>
              <legend className={s.legend} data-csoport={group}>
                <span>{group || (hasGroups ? <Bi hu="További időpontok" en="Other dates" /> : registering ? <Bi hu="Mikor jössz?" en="When are you coming?" /> : <Bi hu="Melyikről iratkozol le?" en="Which date do you want to leave?" />)}</span>
                {registering && group && onePerGroup && items.length > 1 && <span className={s.pickOne} data-egyet><Bi hu="Egyet választhatsz" en="Pick one" /></span>}
              </legend>
              {items.map(e => <Ticket key={e.id} e={e} checked={picked.includes(e.id)} mine={hold.ids.includes(e.id)} disabled={disabledFor(e)} onToggle={() => toggle(e)} registering={registering} />)}
            </fieldset>
          ))}
        </div>

        <div className={s.panel}>
          <ErrorSummary items={summary} version={tries} />
          {registering
            ? <Picks events={pickedEvents} max={maxChoices} onRemove={toggle} />
            : <h2 className={s.h2}><span><Bi hu="Lejelentkezés" en="Unregister" /></span></h2>}
          {registering && hold.ids.length > 0 && hold.until > 0 && <HoldTimer key={hold.until} until={hold.until} full={hold.ids.length === pickedEvents.length} onExpire={clearHold} />}
          {eventsError && <p id="idopont-hiba" className={s.error} role="alert">{eventsError}</p>}
          {registering ? (
            <>
              {field('lastName', 'user', { maxLength: 60, autoComplete: 'family-name', enterKeyHint: 'next' })}
              {field('firstName', 'user', { maxLength: 60, autoComplete: 'given-name', enterKeyHint: 'next' })}
              {emailField}
              {field('city', 'badge', { maxLength: 60, autoComplete: 'address-level2', enterKeyHint: 'done' })}
              <input type="text" name="website" value={values.website} onChange={set('website')} tabIndex={-1} autoComplete="off" aria-hidden="true" className={s.trap} />
            </>
          ) : (
            <>
              <p className={s.note}><Bi hu="Jelöld be az időpontot, és írd be a lemondó kódot a visszaigazoló e-mailből. Az e-mailben lévő linkkel is leiratkozhatsz." en="Tick the date and enter the cancellation code from your confirmation email. The link in that email works too." /></p>
              {emailField}
              {field('code', 'badge', { maxLength: 20, autoComplete: 'off', autoCapitalize: 'characters' })}
              <button type="button" className={s.linkBtn} onClick={resend} data-kod-ujra><Bi hu="Elfelejtettem a kódot" en="I forgot my code" /></button>
            </>
          )}
          {formError && <p className={s.error} role="alert">{formError}</p>}
          {notice && <p className={s.notice} role="status" data-uzenet>{notice}</p>}
          <SubmitButton busy={busy} busyText="Küldés…" data-kuld><Bi hu={registering ? 'Jelentkezem' : 'Lejelentkezem'} en={registering ? 'Register' : 'Unregister'} /></SubmitButton>
          {registering && (
            <>
              <p className={s.note}><Bi hu="Kapsz egy e-mailt, benne egy gombbal: a helyed akkor biztos, ha 15 percen belül megnyomod. Ha egy időpont betelt, várólistára kerülsz, és szólunk, ha bejutottál." en="You will get an email with a button: your place is only confirmed if you press it within 15 minutes. If a date is full you join the waitlist, and we email you when you get in." /></p>
              <details className={s.privacy}>
                <summary>Mi történik az adataiddal? <span lang="en">/ Your data</span></summary>
                <p>A neved rövidítve (vezetéknév és a keresztnév kezdőbetűje) megjelenik a jelentkezők között. Az e-mail címedet és a városodat csak a szervezők látják, kizárólag az esemény szervezéséhez használjuk, és az esemény után legfeljebb 2 hónappal automatikusan töröljük.</p>
                <p lang="en">Your shortened name is shown among the attendees. Your email and city are only seen by the organisers and are deleted at most 2 months after the event.</p>
                <a href={PRIVACY_URL} target="_blank" rel="noopener noreferrer">Adatkezelési tájékoztató / Privacy notice</a>
              </details>
            </>
          )}
        </div>
      </form>
      {attendees}
    </>
  );
}
