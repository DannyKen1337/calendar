"use client";
import { useCallback, useEffect, useState } from 'react';
import useLiveRefresh from '@/lib/useLiveRefresh';
import s from './TestMailbox.module.css';

// Teszt postafiók (app/(naptar)/teszt-posta, lib/testMailbox.js): a tesztkörnyezet levelei, úgy, ahogy a címzett látná. Magától
// frissül; a levél zárt keretben van, a gombjai új lapon nyílnak.
const when = (d) => new Date(d).toLocaleString('hu-HU', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' });

export default function TestMailbox() {
  const [mails, setMails] = useState(null);
  const [openId, setOpenId] = useState(null);
  const load = useCallback(async () => {
    const res = await fetch('/api/test-env/posta', { cache: 'no-store' });
    const data = await res.json().catch(() => null);
    if (res.ok && data?.mails) setMails(data.mails);
  }, []);
  // Az első betöltés külső rendszerből (API) szinkronizál, ezért effektben fut
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load().catch(() => {}); }, [load]);
  useLiveRefresh(load, 2000);
  const clear = async () => { await fetch('/api/test-env/posta', { method: 'DELETE' }); setOpenId(null); load(); };
  const open = mails?.find(m => m.id === openId) || null;

  return (
    <main className={s.page} data-teszt-posta>
      <header className={s.head}>
        <div>
          <h1>Teszt postafiók</h1>
          <p>Itt látod azokat a leveleket, amiket a rendszer a tesztkörnyezetből küldene. Valódi címre innen semmi nem megy ki.</p>
        </div>
        {mails?.length > 0 && <button type="button" onClick={clear}>Kiürítés</button>}
      </header>
      {!mails ? <p className={s.empty}>Betöltés…</p> : !mails.length ? <p className={s.empty}>Még nincs levél. Jelentkezz például egy prerelease-re a tesztkörnyezetben, és pár másodperc múlva itt lesz.</p> : (
        <div className={s.cols}>
          <ul className={`${s.list} ${open ? s.hasOpen : ''}`}>
            {mails.map(m => (
              <li key={m.id}>
                <button type="button" aria-pressed={m.id === openId} onClick={() => setOpenId(m.id)} data-teszt-level>
                  <b>{m.subject}</b><span>{m.to}</span><time>{when(m.at)}</time>
                </button>
              </li>
            ))}
          </ul>
          {open ? (
            <article className={s.mail}>
              <button type="button" className={s.back} onClick={() => setOpenId(null)}>‹ Levelek</button>
              <h2>{open.subject}</h2>
              <p>Címzett: <b>{open.to}</b></p>
              {open.html
                ? <iframe title={`Levél: ${open.subject}`} sandbox="allow-popups allow-popups-to-escape-sandbox" srcDoc={`<base target="_blank">${open.html}`} />
                : <pre>{open.text}</pre>}
            </article>
          ) : <p className={`${s.empty} ${s.pick}`}>Válassz egy levelet.</p>}
        </div>
      )}
    </main>
  );
}
