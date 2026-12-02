"use client";
import { useEffect, useRef } from 'react';

// Azonnali frissítés (2026-12-02, a felhasználó kérése): a lap pár másodpercenként egyetlen számot kér le (/api/live), és csak
// akkor tölti újra az adatokat, ha az megváltozott (jelentkezés, leiratkozás, törlés, módosítás: lib/publicCache.js). Csak
// látható lapon fut; visszatéréskor rögtön megnézi. Az időzített teljes frissítés (useLiveRefresh) tartalékként megmarad.
export default function useLiveVersion(onChange, intervalMs, enabled = true) {
  const callback = useRef(onChange);
  useEffect(() => { callback.current = onChange; });
  useEffect(() => {
    if (!enabled) return undefined;
    let seen = null, running = false, stopped = false;
    const check = async () => {
      if (running || document.visibilityState !== 'visible') return;
      running = true;
      try {
        const res = await fetch('/api/live');
        const { v } = await res.json();
        if (res.ok && !stopped) {
          const changed = seen !== null && v !== seen;
          if (changed) await callback.current(v);
          seen = v;
        }
      } catch { /* a következő körben újra */ }
      running = false;
    };
    check();
    const timer = setInterval(check, intervalMs);
    document.addEventListener('visibilitychange', check);
    return () => { stopped = true; clearInterval(timer); document.removeEventListener('visibilitychange', check); };
  }, [intervalMs, enabled]);
}
