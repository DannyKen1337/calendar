"use client";
import { useEffect, useState, useSyncExternalStore } from 'react';
import { askInstall, bannerState, dismissBanner, isBannerPage, subscribeInstall } from '@/lib/installApp';
import { AddIcon, ShareIcon } from './InstallIcons';
import s from './AppSetup.module.css';

const DELAY_MS = 4000;

// A főoldalon csak az első görgetés után jelenik meg, hogy ne kerüljön a nyitókép alsó gombjára
function useReady(pathname) {
  const [readyPath, setReadyPath] = useState(null);
  useEffect(() => {
    const check = () => {
      if (pathname === '/' && window.scrollY < window.innerHeight * 0.15) return;
      window.removeEventListener('scroll', check);
      setReadyPath(pathname);
    };
    const timer = setTimeout(() => {
      window.addEventListener('scroll', check, { passive: true });
      check();
    }, DELAY_MS);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('scroll', check);
    };
  }, [pathname]);
  return readyPath === pathname;
}

export default function InstallPrompt({ pathname }) {
  const state = useSyncExternalStore(subscribeInstall, bannerState, () => '');
  const ready = useReady(pathname);
  if (!state || !ready || !isBannerPage(pathname)) return null;
  const calendar = pathname === '/naptar'; // a naptár külön alkalmazás (naptar/page.jsx)
  const install = async () => { if ((await askInstall()) !== 'accepted') dismissBanner(); };
  return (
    <div className={s.space}>
      <aside className={s.banner} aria-label="Tavern alkalmazás telepítése" data-telepito-banner={state}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className={s.icon} src={calendar ? '/naptar-icon-192.png' : '/tavern-icon-192.png'} alt="" width="48" height="48" />
        <div className={s.text}>
          <b>{calendar ? 'Tavern Naptár' : 'Tavern'} a telefonodon</b>
          {state === 'ios'
            ? <span>Nyomd meg a <ShareIcon /> <strong>Megosztás</strong> ikont, majd a <AddIcon /> <strong>Főképernyőhöz adás</strong> gombot.</span>
            : <button type="button" className={s.install} onClick={install}>Telepítés appként</button>}
        </div>
        <button type="button" className={s.bannerClose} onClick={dismissBanner} aria-label="Bezárás">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
        </button>
      </aside>
    </div>
  );
}
