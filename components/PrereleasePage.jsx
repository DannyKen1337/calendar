"use client";
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { getGameTheme } from '@/lib/gameThemes';
import { getGameConfig } from '@/lib/gameConfig';
import { Field, ErrorSummary, SubmitButton, Success, ICONS } from '@/components/FormKit';
import { groupEvents, choiceError, PRERELEASE_CITIES } from '@/lib/prerelease';
import base from './RegistrationPage.module.css';
import s from './PrereleasePage.module.css';

// Pokémon prerelease jelentkezés (www.tavern.hu/pokemon/prerelease-<város>; lib/prerelease.js, app/api/prerelease). Két nyelven (magyar / angol),
// mint a régi pokemon-debrecen.vercel.app oldal. Két fül: jelentkezés (több időpont, a szabály az adminban állítható) és
// lejelentkezés (e-mail + lemondó kód; a levélben leiratkozó link is van). Alul a „Ki jön?” lista, a várólista sorszámmal.
const PRIVACY_URL = process.env.NEXT_PUBLIC_PRIVACY_URL || '/adatkezeles';
const TAP = { display: 'inline-flex', alignItems: 'center', minHeight: 44 };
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
const check = (f, v) => (f === 'email' ? (EMAIL.test(v.trim()) ? '' : MSG.email) : (v.trim() ? '' : MSG[f]));

function when(date) {
  const d = new Date(date);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleDateString('hu-HU', { month: 'long', day: 'numeric', weekday: 'long', hour: '2-digit', minute: '2-digit' });
}

function Slot({ e, checked, onToggle, disabled, mode }) {
  const full = e.current_players >= e.max_players;
  const free = Math.max(0, e.max_players - e.current_players);
  return (
    <label className={`${s.slot} ${checked ? s.slotOn : ''} ${disabled ? s.slotOff : ''}`} data-idopont={e.id}>
      <input id={`idopont-${e.id}`} type="checkbox" className={s.hidden} checked={checked} disabled={disabled} onChange={onToggle} />
      <span className={s.box} aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M5 12.5l4.2 4.2L19 7" /></svg></span>
      <span className={s.slotText}>
        <b>{e.name}</b>
        <span className={s.slotWhen}>{when(e.date)} · {e.storeName}</span>
        {mode === 'register' && (!e.is_open
          ? <span className={s.closed}>Lezárva / Closed</span>
          : full
            ? <span className={s.full}>Betelt – várólistára kerülsz / Full – waitlist{e.queue_count ? ` (${e.queue_count})` : ''}</span>
            : <span className={s.freeTxt}>{free} hely szabad / {free} {free === 1 ? 'place' : 'places'} left · {e.current_players} / {e.max_players}</span>)}
        {mode === 'unregister' && !e.is_open && <span className={s.closed}>Lezárva: nem lehet leiratkozni / Closed: can&apos;t unregister</span>}
      </span>
    </label>
  );
}

export default function PrereleasePage({ city, events = [], settings, maintenance = false, loadError = false }) {
  const router = useRouter();
  const theme = getGameTheme('Pokémon TCG');
  const vars = { '--accent': theme.accent, '--accent-text': theme.accentText, '--panel': theme.panel, '--glow': theme.glow, background: theme.bg };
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

  const shell = (content) => (
    <main className={base.page} style={vars} data-prerelease>
      <div className={base.wrap}>{content}</div>
    </main>
  );
  const header = (
    <header className={base.head}>
      <span className={base.logo}><img src={getGameConfig('Pokémon TCG').logo || '/jatekok/egyeb.png'} alt="Pokémon TCG" /></span>
      <p className={base.kicker}>Tavern · Pokémon TCG</p>
      <h1 className={base.title}>Prerelease {PRERELEASE_CITIES[city].name}</h1>
      <p className={base.when}>Nyisd ki elsőként az új szettet! / Open the new set first!</p>
    </header>
  );
  if (maintenance || loadError) {
    return shell(<>{header}<div className={`${base.panel} ${base.center}`}><p className={base.p}>{maintenance ? 'A jelentkezés átmenetileg nem elérhető. Nézz vissza később! / Registration is temporarily unavailable. Please check back later.' : 'Az oldal most nem tölthető be. Próbáld újra pár perc múlva. / The page could not be loaded. Please try again in a few minutes.'}</p></div></>);
  }

  const { maxChoices, onePerGroup } = settings;
  const groups = groupEvents(events);
  const hasGroups = groups.some(g => g.group);
  const pickedEvents = events.filter(e => picked.includes(e.id));
  const set = (f) => (ev) => { setValues(v => ({ ...v, [f]: ev.target.value })); if (serverErr[f]) setServerErr(x => ({ ...x, [f]: '' })); };
  const leave = (f) => () => { if (values[f]) setTouched(t => ({ ...t, [f]: true })); };
  const errorOf = (f) => serverErr[f] || ((touched[f] || tries > 0) ? check(f, values[f]) : '');
  const okOf = (f) => !!values[f].trim() && !check(f, values[f]) && !serverErr[f];
  const switchTab = (t) => { setTab(t); setTries(0); setServerErr({}); setFormError(''); setNotice(''); setPicked([]); };

  // Kiválasztás: csoportonként egynél (ha a szabály ezt kéri) a csoport másik időpontja helyett ezt jelöli be
  const toggle = (e) => {
    setServerErr(x => ({ ...x, events: '' }));
    setPicked(cur => {
      if (cur.includes(e.id)) return cur.filter(id => id !== e.id);
      let next = cur;
      if (tab === 'register' && onePerGroup && e.group) next = next.filter(id => events.find(x => x.id === id)?.group !== e.group);
      return [...next, e.id];
    });
  };
  const limitReached = tab === 'register' && maxChoices > 0 && picked.length >= maxChoices;

  const rule = tab === 'register' && tries > 0 ? choiceError(pickedEvents, settings) : null;
  const eventsError = serverErr.events || (rule ? `${rule.hu} / ${rule.en}` : '') || (tab === 'unregister' && tries > 0 && !picked.length ? 'Jelöld be, melyik időpontról iratkozol le. / Please tick the date(s).' : '');
  const fields = tab === 'register' ? REG_FIELDS : ['email', 'code'];
  const summary = tries > 0 ? [
    ...fields.filter(f => errorOf(f)).map(f => ({ id: `pre-${f}`, label: LABELS[f], message: errorOf(f) })),
    ...(eventsError && events[0] ? [{ id: `idopont-${events[0].id}`, label: LABELS.events, message: eventsError }] : []),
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
    if (fields.some(f => check(f, values[f]))) return;
    if (tab === 'register' && choiceError(pickedEvents, settings)) return;
    if (tab === 'unregister' && !picked.length) return;
    setBusy(true);
    try {
      const { ok, data } = await call(tab === 'register'
        ? { action: 'register', lastName: values.lastName, firstName: values.firstName, email: values.email, city: values.city, eventIds: picked, website: values.website }
        : { action: 'unregister', email: values.email, code: values.code, eventIds: picked });
      if (!ok) {
        const msg = data?.error || 'Most nem sikerült. Próbáld újra. / Something went wrong. Please try again.';
        if (data?.field) setServerErr(x => ({ ...x, [data.field]: msg })); else setFormError(msg);
        return;
      }
      setResult({ mode: tab, ...data });
      router.refresh(); // a létszámok és a „Ki jön?” lista frissül
    } catch {
      setFormError('Hálózati hiba. Ellenőrizd az internetkapcsolatot. / Network error. Please check your connection.');
    } finally {
      setBusy(false);
    }
  };
  const resend = async () => {
    setTries(n => n + 1);
    setNotice(''); setFormError('');
    if (check('email', values.email)) { setTouched(t => ({ ...t, email: true })); return; }
    const { ok, data } = await call({ action: 'resend_code', email: values.email });
    if (ok) setNotice(data.message); else setFormError(data?.error || 'Most nem sikerült. / Something went wrong.');
  };

  const attendees = events.length > 0 && (
    <section className={base.panel} aria-labelledby="ki-jon" data-ki-jon>
      <h2 id="ki-jon" className={s.h2}>Ki jön? / Attendees</h2>
      <div className={s.cols}>
        {events.map(e => {
          const inList = e.attendees.filter(a => !a.queue);
          const queue = e.attendees.filter(a => a.queue);
          return (
            <div key={e.id} className={s.col} data-lista={e.id}>
              <h3>{e.name}<span>{when(e.date)}</span></h3>
              {inList.length ? <ul>{inList.map((a, i) => <li key={i}>{a.name}</li>)}</ul> : <p className={base.muted}>Még senki / No one yet</p>}
              {queue.length > 0 && <><h4>Várólista / Waitlist</h4><ol>{queue.map((a, i) => <li key={i} data-varolista-sorszam={i + 1}>{a.name}</li>)}</ol></>}
            </div>
          );
        })}
      </div>
    </section>
  );

  if (result) {
    const items = result.results || [];
    return shell(
      <>
        {header}
        <div className={base.panel}>
          <Success title={result.mode === 'register' ? 'Megkaptuk a jelentkezésed! / Registration received!' : 'Leiratkoztál / Unregistered'} waiting={result.mode === 'register' && items.some(r => r.isQueue)}>
            <ul className={s.resultList} data-eredmeny>
              {items.map(r => (
                <li key={r.id}>
                  <b>{r.name || events.find(e => e.id === r.id)?.name}</b>{' – '}
                  {r.error ? <span className={s.closed}>{r.error}</span>
                    : result.mode === 'unregister' ? 'leiratkozva / unregistered'
                      : r.isQueue ? <span data-varolista-hely>várólista{r.queuePosition ? `: ${r.queuePosition}. a sorban / waitlist #${r.queuePosition}` : ' / waitlist'}</span>
                        : 'biztos hely / place confirmed'}
                </li>
              ))}
            </ul>
            {result.mode === 'register' && result.mailSent && <p className={base.muted}>A visszaigazolást és a lemondó kódot elküldtük e-mailben. / We have emailed your confirmation and cancellation code.</p>}
          </Success>
          <button type="button" className={s.again} onClick={() => { setResult(null); switchTab(result.mode); }}>Vissza / Back</button>
        </div>
        {attendees}
      </>
    );
  }

  return shell(
    <>
      {header}
      <div className={`${base.panel} ${s.rules}`} data-szabalyok>
        <ul>
          {maxChoices > 0 && <li>Legfeljebb <b>{maxChoices}</b> időpontot választhatsz. / You can pick up to <b>{maxChoices}</b> dates.</li>}
          {onePerGroup && hasGroups && <li>Csoportonként csak <b>egy</b> időpontot. / Only <b>one</b> date per option.</li>}
          <li>Ha betelt, várólistára kerülsz, és e-mailben szólunk, ha bejutottál. / If it is full, you go on the waitlist and we email you when you get in.</li>
          <li>Jelentkezéskor e-mailben kapsz egy lemondó kódot és leiratkozó linket. / After registering you get a cancellation code and link by email.</li>
          <li>Lezárt időpontról már nem lehet leiratkozni. / You can&apos;t unregister from a closed date.</li>
        </ul>
      </div>

      {events.length === 0 ? (
        <div className={`${base.panel} ${base.center}`} data-nincs-prerelease><p className={base.p}>Jelenleg nincs meghirdetett prerelease. / No prerelease is announced at the moment.</p><a className={base.cta} href="/naptar">Eseménynaptár / Calendar</a></div>
      ) : (
        <form onSubmit={submit} noValidate className={`${base.panel} ${base.form}`}>
          <div className={s.tabs} role="tablist" aria-label="Jelentkezés vagy lejelentkezés / Register or unregister">
            <button type="button" role="tab" aria-selected={tab === 'register'} className={tab === 'register' ? s.tabOn : ''} onClick={() => switchTab('register')} data-ful="register">Jelentkezés<br /><small>Register</small></button>
            <button type="button" role="tab" aria-selected={tab === 'unregister'} className={tab === 'unregister' ? s.tabOn : ''} onClick={() => switchTab('unregister')} data-ful="unregister">Lejelentkezés<br /><small>Unregister</small></button>
          </div>
          <ErrorSummary items={summary} version={tries} />

          {tab === 'register' ? (
            <>
              <Field id="pre-lastName" label={LABELS.lastName} icon={ICONS.user} value={values.lastName} onChange={set('lastName')} onBlur={leave('lastName')} error={errorOf('lastName')} ok={okOf('lastName')} maxLength={60} autoComplete="family-name" enterKeyHint="next" />
              <Field id="pre-firstName" label={LABELS.firstName} icon={ICONS.user} value={values.firstName} onChange={set('firstName')} onBlur={leave('firstName')} error={errorOf('firstName')} ok={okOf('firstName')} maxLength={60} autoComplete="given-name" enterKeyHint="next" />
              <Field id="pre-email" label={LABELS.email} icon={ICONS.mail} type="email" inputMode="email" value={values.email} onChange={set('email')} onBlur={leave('email')} error={errorOf('email')} ok={okOf('email')} maxLength={120} autoComplete="email" autoCapitalize="none" enterKeyHint="next" />
              <Field id="pre-city" label={LABELS.city} icon={ICONS.badge} value={values.city} onChange={set('city')} onBlur={leave('city')} error={errorOf('city')} ok={okOf('city')} maxLength={60} autoComplete="address-level2" enterKeyHint="done" />
              <input type="text" name="website" value={values.website} onChange={set('website')} tabIndex={-1} autoComplete="off" aria-hidden="true" className={s.trap} />
            </>
          ) : (
            <>
              <Field id="pre-email" label={LABELS.email} icon={ICONS.mail} type="email" inputMode="email" value={values.email} onChange={set('email')} onBlur={leave('email')} error={errorOf('email')} ok={okOf('email')} maxLength={120} autoComplete="email" autoCapitalize="none" enterKeyHint="next" />
              <Field id="pre-code" label={LABELS.code} icon={ICONS.badge} hint="A visszaigazoló e-mailben találod. / It is in your confirmation email." value={values.code} onChange={set('code')} onBlur={leave('code')} error={errorOf('code')} ok={okOf('code')} maxLength={20} autoComplete="off" autoCapitalize="characters" />
              <button type="button" className={s.linkBtn} onClick={resend} data-kod-ujra>Elfelejtettem a kódot / I forgot my code</button>
            </>
          )}

          <fieldset className={s.slots} aria-describedby={eventsError ? 'idopont-hiba' : undefined}>
            <legend className={s.legend}>
              {tab === 'register' ? 'Válassz időpontot / Pick your dates' : 'Melyikről iratkozol le? / Unregister from'}
              {tab === 'register' && maxChoices > 0 && <span className={s.counter} data-szamlalo>{picked.length}/{maxChoices}</span>}
            </legend>
            {groups.map(({ group, items }) => (
              <div key={group || '-'} className={s.group}>
                {hasGroups && <h3 className={s.groupTitle}>{group || 'Egyéb időpontok / Other dates'}</h3>}
                {items.map(e => {
                  const on = picked.includes(e.id);
                  const sameGroupSwap = onePerGroup && e.group && picked.some(id => events.find(x => x.id === id)?.group === e.group);
                  const disabled = tab === 'register' ? (!e.is_open || (!on && limitReached && !sameGroupSwap)) : !e.is_open;
                  return <Slot key={e.id} e={e} checked={on} disabled={disabled} onToggle={() => toggle(e)} mode={tab} />;
                })}
              </div>
            ))}
            {eventsError && <p id="idopont-hiba" className={base.formError} role="alert">{eventsError}</p>}
          </fieldset>

          {formError && <div className={base.formError} role="alert">{formError}</div>}
          {notice && <div className={s.notice} role="status" data-uzenet>{notice}</div>}
          <SubmitButton busy={busy} busyText="Küldés… / Sending…" data-kuld>{tab === 'register' ? 'Jelentkezem! / Register' : 'Lejelentkezem / Unregister'}</SubmitButton>

          {tab === 'register' && (
            <p className={base.privacy}>
              A neved rövidítve (vezetéknév + a keresztnév kezdőbetűje) nyilvánosan megjelenik a jelentkezők között. Az e-mail címedet és a városodat csak a szervezők látják, kizárólag az esemény szervezéséhez használjuk, és az esemény után legfeljebb 2 hónappal automatikusan töröljük.
              {' '}<i>Your shortened name is shown publicly among the attendees; your email and city are only seen by the organisers and are deleted at most 2 months after the event.</i>
              {' '}<a style={TAP} href={PRIVACY_URL} target="_blank" rel="noopener noreferrer">Adatkezelési tájékoztató / Privacy notice</a>
            </p>
          )}
        </form>
      )}
      {attendees}
      <nav className={base.back}><a href="/naptar">‹ Eseménynaptár / Calendar</a></nav>
    </>
  );
}
