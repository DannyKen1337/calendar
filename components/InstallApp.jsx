"use client";
import Link from 'next/link';
import { useRef, useSyncExternalStore } from 'react';
import { askInstall, installState, subscribeInstall } from '@/lib/installApp';
import { ShareIcon } from './InstallIcons';

const STEPS = {
  ios: [
    <>Koppints a <b>Megosztás</b> gombra <ShareIcon />. Ha nem látod, a <b>⋯</b> menüben van.</>,
    <>Görgess lejjebb, és válaszd a <b>Főképernyőhöz adás</b> sort.</>,
    <>Koppints a <b>Hozzáadás</b> gombra.</>,
  ],
  android: [
    <>Koppints a böngésző <b>⋮</b> menüjére.</>,
    <>Válaszd a <b>Hozzáadás a kezdőképernyőhöz</b> vagy az <b>Alkalmazás telepítése</b> sort.</>,
    <>Koppints a <b>Telepítés</b> gombra.</>,
  ],
  'masik-app': [
    <>Ebből az alkalmazásból nem lehet telepíteni. Koppints a <b>⋯</b> vagy <b>⋮</b> menüre.</>,
    <>Válaszd a <b>Megnyitás böngészőben</b> sort.</>,
    <>Ott koppints újra a <b>Tavern a telefonodra</b> gombra.</>,
  ],
};

export default function InstallApp({ links = false }) {
  const state = useSyncExternalStore(subscribeInstall, installState, () => '');
  const dialog = useRef(null);
  if (state === 'app') {
    return links ? (
      <nav className="tavern-app-links" aria-label="A Tavern oldalai" data-app-linkek>
        <Link href="/">Főoldal</Link><Link href="/hirek">Hírek</Link><Link href="/elorendeles">Előrendelés</Link><Link href="/liga">Ligák</Link>
      </nav>
    ) : null;
  }
  const steps = STEPS[state];
  if (!steps) return null;
  const open = async () => { if (state !== 'android' || !(await askInstall())) dialog.current?.showModal(); };
  const close = () => dialog.current?.close();
  return (
    <>
      <button type="button" className="tavern-app-button" onClick={open} data-telepites>Tavern a telefonodra</button>
      <dialog ref={dialog} className="tavern-app-dialog" aria-labelledby="telepites-cim" onClick={(e) => { if (e.target === dialog.current) close(); }}>
        <div className="tavern-app-body">
          <h2 id="telepites-cim">Tavern a telefonodra</h2>
          <p>A Tavern ikonja a többi alkalmazásod közé kerül, és egy koppintással megnyílik.</p>
          <ol>{steps.map((step, i) => <li key={i}><span>{step}</span></li>)}</ol>
          <button type="button" className="tavern-app-close" onClick={close}>Rendben</button>
        </div>
      </dialog>
    </>
  );
}
