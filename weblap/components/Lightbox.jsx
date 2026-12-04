"use client";
import { useCallback, useEffect, useRef } from 'react';
import s from '@/weblap/fooldal.module.css';
import SafeImg from '@/weblap/components/SafeImg';

// Egy kép nagyban (teljes képernyő): nyilak, Esc, billentyűzet és ujjal lapozás, a szomszéd képek előre betöltődnek.
// pictures: [{ id, src, thumb, alt, caption }]; title: az album neve; alt(kép, sorszám): a leírása; open: a megnyitott kép
// sorszáma vagy null, setOpen: a beállítója. Bezáráskor a fókusz a legutóbb nézett kép gombjára kerül (data-kep).
export default function Lightbox({ pictures, title, alt, open, setOpen }) {
  const closeRef = useRef(null);
  const touch = useRef(null);
  const n = pictures.length;
  const go = useCallback((d) => setOpen(i => (i === null ? i : (i + d + n) % n)), [n, setOpen]);
  const close = useCallback(() => { document.querySelectorAll('[data-kep]')[open]?.focus(); setOpen(null); }, [open, setOpen]);

  useEffect(() => {
    if (open === null) return undefined;
    document.documentElement.style.overflow = 'hidden';
    const onKey = (e) => {
      if (e.key === 'Escape') close();
      else if (e.key === 'ArrowRight') go(1);
      else if (e.key === 'ArrowLeft') go(-1);
    };
    addEventListener('keydown', onKey);
    return () => { removeEventListener('keydown', onKey); document.documentElement.style.overflow = ''; };
  }, [open, go, close]);
  useEffect(() => { if (open !== null) closeRef.current?.focus(); }, [open === null]); // eslint-disable-line react-hooks/exhaustive-deps

  const cur = open !== null ? pictures[open] : null;
  return (
    <>
      {cur && (
        <div className={s.lightbox} role="dialog" aria-modal="true" aria-label={`${title}: ${open + 1}. kép a(z) ${n} közül`} data-nagyito
          onTouchStart={(e) => { touch.current = e.touches[0].clientX; }}
          onTouchEnd={(e) => { const dx = e.changedTouches[0].clientX - (touch.current ?? 0); if (Math.abs(dx) > 50) go(dx < 0 ? 1 : -1); touch.current = null; }}>
          <div className={s.lightboxBar}>
            <span>{open + 1} / {n}</span>
            <button ref={closeRef} type="button" className={s.close} aria-label="Bezárás" onClick={close}>
              <svg viewBox="0 0 10 10" aria-hidden="true"><path d="M1 1l8 8M9 1l-8 8" stroke="currentColor" strokeWidth="1.6" /></svg>
            </button>
          </div>
          <figure className={s.lightboxFig} onClick={(e) => { if (e.target === e.currentTarget) close(); }}>
            <SafeImg key={cur.src} src={cur.src} alts={[cur.thumb]} alt={alt(cur, open)} />
            {cur.caption && <figcaption>{cur.caption}</figcaption>}
          </figure>
          {n > 1 && (
            <>
              <button type="button" className={`${s.lightboxNav} ${s.lightboxPrev}`} aria-label="Előző kép" onClick={() => go(-1)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg></button>
              <button type="button" className={`${s.lightboxNav} ${s.lightboxNext}`} aria-label="Következő kép" onClick={() => go(1)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg></button>
              {/* a szomszéd képek előre betöltve */}
              <span hidden>{[...new Set([(open + n - 1) % n, (open + 1) % n])].filter(i => i !== open).map(i => (
                // eslint-disable-next-line @next/next/no-img-element
                <img key={i} src={pictures[i].src} alt="" referrerPolicy="no-referrer" />
              ))}</span>
            </>
          )}
        </div>
      )}
    </>
  );
}
