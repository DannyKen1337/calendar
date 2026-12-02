"use client";
import { useEffect, useState } from 'react';
import { cityPath, formatFt, PRERELEASE_CITIES } from '@/lib/prerelease';
import s from './PrereleasePage.module.css';

// A jelentkezés megerősítése az e-mailben kapott gombbal (app/(naptar)/pokemon/megerosites). Megnyitáskor a böngésző küldi el
// (POST), így a levelezők linkellenőrzői, amelyek csak letöltik az oldalt, nem erősítenek meg semmit.
const Bi = ({ hu, en }) => <>{hu}<span lang="en" className={s.en}>{en}</span></>;
const when = (d) => new Date(d).toLocaleDateString('hu-HU', { month: 'long', day: 'numeric', weekday: 'long', hour: '2-digit', minute: '2-digit' });

export default function PrereleaseConfirm({ token, city }) {
  const [state, setState] = useState({ step: 'loading' }); // loading | done | gone | error
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let alive = true;
    fetch('/api/prerelease', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'confirm', token }) })
      .then(async (res) => ({ status: res.status, data: await res.json().catch(() => null) }))
      .then(({ status, data }) => { if (alive) setState(data?.success ? { step: 'done', results: data.results } : { step: status === 404 || status === 400 ? 'gone' : 'error' }); })
      .catch(() => { if (alive) setState({ step: 'error' }); });
    return () => { alive = false; };
  }, [token, attempt]);

  return (
    <main className={s.page} data-megerosites={state.step}>
      <div className={s.wrap}>
        <div className={s.done} role="status">
          {state.step === 'loading' && <p className={s.lead}><Bi hu="Megerősítjük a jelentkezésed…" en="Confirming your registration…" /></p>}
          {state.step === 'done' && (
            <>
              <h1 className={s.doneTitle}><Bi hu="Megerősítetted a jelentkezésed!" en="Your registration is confirmed!" /></h1>
              <ul className={s.results}>
                {state.results.map(r => (
                  <li key={r.id}>
                    <b>{r.name}</b>
                    <span>{when(r.date)}{r.price ? `, ${formatFt(r.price)}` : ''}</span>
                    {r.isQueue
                      ? <span data-varolista-hely><Bi hu={r.queuePosition ? `Várólista, ${r.queuePosition}. vagy a sorban` : 'Várólistán vagy'} en={r.queuePosition ? `Waitlist, number ${r.queuePosition}` : 'You are on the waitlist'} /></span>
                      : <span><Bi hu="Biztos helyed van" en="Your place is confirmed" /></span>}
                  </li>
                ))}
              </ul>
              <p className={s.note}><Bi hu="Elküldtük e-mailben a részleteket, a leiratkozó linket és a lemondó kódot." en="We have emailed the details, the unregister links and your cancellation code." /></p>
            </>
          )}
          {state.step === 'gone' && (
            <>
              <h1 className={s.doneTitle}><Bi hu="Ez a link már nem érvényes" en="This link is no longer valid" /></h1>
              <p className={s.note}><Bi hu="A jelentkezést 15 percen belül kell megerősíteni. Utána töröljük, hogy a hely másé lehessen. Nyugodtan jelentkezz újra." en="You have 15 minutes to confirm. After that we delete the registration so someone else can have the place. You can register again." /></p>
            </>
          )}
          {state.step === 'error' && (
            <>
              <h1 className={s.doneTitle}><Bi hu="Most nem sikerült megerősíteni" en="We could not confirm it just now" /></h1>
              <button type="button" className={s.again} onClick={() => { setState({ step: 'loading' }); setAttempt(n => n + 1); }}><Bi hu="Újra" en="Try again" /></button>
            </>
          )}
        </div>
        {city && state.step !== 'loading' && <nav className={s.foot}><a href={cityPath(city)}><Bi hu={`Prerelease ${PRERELEASE_CITIES[city].name}`} en="Back to the dates" /></a></nav>}
      </div>
    </main>
  );
}
