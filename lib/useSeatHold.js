"use client";
import { useCallback, useEffect, useRef, useState } from 'react';

// Helytartás a böngészőben (a szerver része: lib/seatHolds.js). hold: { ids: amit megkaptunk, until: meddig (ms) }.
// request(ids): pontosan ezeket kéri (üres: elengedi mind); keep(ids): gépelés közben hosszabbít, legfeljebb 15 mp-enként;
// clear(): lejárt vagy elhasználódott; id(): a böngésző azonosítója a jelentkezéshez. Hiba esetén a jelentkezés tartás
// nélkül is működik. A lap elhagyásakor a hely rögtön felszabadul.
const KEEP_MS = 15000;

export default function useSeatHold(city) {
  const [hold, setHold] = useState({ ids: [], until: 0 });
  const holder = useRef('');
  const last = useRef(0);
  const order = useRef(0);

  const request = useCallback(async (ids) => {
    if (!holder.current) holder.current = crypto.randomUUID();
    last.current = Date.now();
    const mine = ++order.current;
    try {
      const res = await fetch('/api/prerelease', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'hold', place: city, holder: holder.current, eventIds: ids }) });
      const data = await res.json().catch(() => null);
      if (mine !== order.current) return; // közben már újabb kérés ment
      setHold({ ids: res.ok && data?.held ? data.held : [], until: Date.now() + (data?.seconds || 0) * 1000 });
    } catch { /* tartás nélkül is lehet jelentkezni */ }
  }, [city]);
  const keep = useCallback((ids) => { if (ids.length && Date.now() - last.current > KEEP_MS) request(ids); }, [request]);
  const clear = useCallback(() => setHold({ ids: [], until: 0 }), []);
  const id = useCallback(() => holder.current, []);

  useEffect(() => {
    const release = () => { if (holder.current) navigator.sendBeacon('/api/prerelease', new Blob([JSON.stringify({ action: 'hold', place: city, holder: holder.current, eventIds: [] })], { type: 'application/json' })); };
    window.addEventListener('pagehide', release);
    return () => window.removeEventListener('pagehide', release);
  }, [city]);

  return { hold, request, keep, clear, id };
}

// Hány másodpercig tartjuk még a helyet; lejártakor szól
export function useCountdown(until, onEnd) {
  const [left, setLeft] = useState(null);
  const end = useRef(onEnd);
  useEffect(() => { end.current = onEnd; });
  useEffect(() => {
    const tick = () => {
      const n = Math.max(0, Math.ceil((until - Date.now()) / 1000));
      setLeft(n);
      if (!n) { clearInterval(timer); end.current(); }
    };
    const timer = setInterval(tick, 250);
    return () => clearInterval(timer);
  }, [until]);
  return left;
}
