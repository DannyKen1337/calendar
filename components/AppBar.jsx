"use client";
import Link from 'next/link';
import { useEffect, useSyncExternalStore } from 'react';
import { installState, isBannerPage, isBarPage, subscribeInstall } from '@/lib/installApp';
import s from './AppBar.module.css';

const Icon = ({ children }) => <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>;
const TABS = [
  { href: '/', label: 'Főoldal', on: /^\/($|hirek)/, icon: <path d="M3.5 11 12 4l8.5 7M6 9.5V20h4.5v-5.5h3V20H18V9.5" /> },
  { href: '/naptar', label: 'Naptár', on: /^\/(naptar|esemeny|jelentkezes|pokemon)/, icon: <><rect x="4" y="5.5" width="16" height="14.5" rx="2.5" /><path d="M4 10.5h16M8.5 3.5v4M15.5 3.5v4" /></> },
  { href: '/elorendeles', label: 'Előrendelés', on: /^\/elorendeles/, icon: <path d="m12 3.5 8 4.2v8.6l-8 4.2-8-4.2V7.7L12 3.5ZM4.3 7.9 12 12l7.7-4.1M12 12v8.3" /> },
  { href: '/liga', label: 'Ligák', on: /^\/liga/, icon: <path d="M8 4h8v5a4 4 0 0 1-8 0V4ZM8 5.5H4.5c0 3 1.2 4.7 3.7 5M16 5.5h3.5c0 3-1.2 4.7-3.7 5M12 13v4M8.5 20h7M9.5 20c0-2 1-3 2.5-3s2.5 1 2.5 3" /> },
  { href: '/galeria', label: 'Galéria', on: /^\/galeria/, icon: <><rect x="3.5" y="5" width="17" height="14" rx="2.5" /><path d="m4 16.5 4.5-4.5 3.5 3.5 2.5-2.5 5.5 5" /><circle cx="15.5" cy="9.3" r="1.3" /></> },
];
const STALE_MS = 30 * 60 * 1000;

// Az alkalmazásban nincs címsor és frissítés gomb: ha sokáig a háttérben volt, visszatéréskor friss oldalt tölt. Űrlapos oldalon
// nem, hogy a félig kitöltött adat ne vesszen el.
function useFreshReturn(on, pathname) {
  useEffect(() => {
    if (!on || !isBannerPage(pathname)) return undefined;
    let left = 0;
    const onChange = () => {
      if (document.visibilityState === 'hidden') left = Date.now();
      else if (left && Date.now() - left > STALE_MS && navigator.onLine) window.location.reload();
    };
    document.addEventListener('visibilitychange', onChange);
    return () => document.removeEventListener('visibilitychange', onChange);
  }, [on, pathname]);
}

// Alsó menüsáv, csak a telepített alkalmazásban; a magassága a --app-bar, ezzel számol minden, ami alul ragad
export default function AppBar({ pathname }) {
  const state = useSyncExternalStore(subscribeInstall, installState, () => '');
  const on = state === 'app' && isBarPage(pathname);
  useFreshReturn(on, pathname);
  useEffect(() => {
    document.documentElement.toggleAttribute('data-app', on);
    return () => document.documentElement.removeAttribute('data-app');
  }, [on]);
  if (!on) return null;
  return (
    <nav className={s.bar} aria-label="Az alkalmazás menüje" data-app-sav>
      {TABS.map(t => (
        <Link key={t.href} href={t.href} aria-current={t.on.test(pathname) ? 'page' : undefined}>
          <Icon>{t.icon}</Icon><span>{t.label}</span>
        </Link>
      ))}
    </nav>
  );
}
