"use client";
import { useCallback, useEffect, useRef, useState, ViewTransition } from 'react';
import Lightbox from '@/weblap/components/Lightbox';
import SafeImg from '@/weblap/components/SafeImg';
import { albumBands } from '@/weblap/lib/albumLayout';
import s from '@/weblap/album.module.css';

// A nagy helyekre a teljes kép kell (a bélyegkép 900 px széles); telefonon a bélyegkép is elég éles, a sizes ezért kisebbet mond
const SIZES = { lead: '(max-width: 820px) 300px, 66vw', close: '(max-width: 820px) 300px, 50vw', small: '(max-width: 820px) 200px, 34vw' };

// A képernyő alatti sávok lapjai pakliban várnak, és görgetéskor oszlanak ki. Script nélkül vagy csökkentett mozgásnál minden kép a helyén van.
function useDealing(ref) {
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    const waiting = [...ref.current.querySelectorAll('[data-sav]')].filter(el => el.dataset.sav !== 'lead' && el.getBoundingClientRect().top > innerHeight * 0.9);
    waiting.forEach(el => { el.dataset.pakli = 'var'; });
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) { e.target.dataset.pakli = 'oszt'; io.unobserve(e.target); }
    }, { rootMargin: '0px 0px -22% 0px' });
    waiting.forEach(el => io.observe(el));
    return () => { io.disconnect(); waiting.forEach(el => { delete el.dataset.pakli; }); };
  }, [ref]);
}

// pictures: [{ id, src, thumb, alt, caption, position }]; title: az album neve; morph: a Galéria kártyájával közös átmenet neve
export default function AlbumTable({ pictures, title, morph }) {
  const root = useRef(null);
  const [open, setOpen] = useState(null);
  useDealing(root);
  const alt = (p, i) => p.alt || p.caption || `${title} – ${i + 1}. kép`;

  // a kiterített lapok felveszik a kép alakját (álló kép: álló lap)
  const fit = useCallback((img) => img.closest('li')?.style.setProperty('--ratio', (img.naturalWidth / img.naturalHeight).toFixed(4)), []);
  // a nagy képek alatt a (Galériából már betöltött) bélyegkép: rögtön kép látszik, és a teljes változattal élesedik ki
  const under = (p, size) => (size !== 'small' && p.thumb ? { backgroundImage: `url("${p.thumb.replaceAll('"', '%22')}")`, backgroundPosition: p.position || '50% 40%' } : undefined);
  const card = (p, i, size) => (
    <button type="button" className={s.card} data-kep onClick={() => setOpen(i)} aria-label={`${alt(p, i)} – nagyítás`}>
      <span className={s.face} style={under(p, size)}>
        <SafeImg src={p.thumb || p.src} alts={[p.src]} alt="" loading={i < 3 ? 'eager' : 'lazy'} fetchPriority={i === 0 ? 'high' : undefined} style={{ objectPosition: p.position || '50% 40%' }}
          onRatio={fit} full={p.thumb ? { srcSet: `${p.thumb} 900w, ${p.src} 2560w`, sizes: SIZES[size] } : undefined} />
        {p.caption && <span className={s.caption}>{p.caption}</span>}
      </span>
    </button>
  );

  return (
    <div className={s.album} ref={root}>
      {albumBands(pictures.length).map(({ kind, from, size }) => (
        <ul key={kind} className={`${s.band} ${s[kind]}`} data-sav={kind} data-db={size}>
          {pictures.slice(from, from + size).map((p, k) => {
            const i = from + k;
            const item = card(p, i, kind === 'lead' && k === 0 ? 'lead' : kind === 'close' ? 'close' : 'small');
            return (
              <li key={p.id || i} style={{ '--i': k }}>
                {i === 0 ? <ViewTransition name={morph} share="morph" default="none"><div className={s.first} data-album-hero>{item}</div></ViewTransition> : item}
              </li>
            );
          })}
        </ul>
      ))}
      <Lightbox pictures={pictures} title={title} alt={alt} open={open} setOpen={setOpen} />
    </div>
  );
}
