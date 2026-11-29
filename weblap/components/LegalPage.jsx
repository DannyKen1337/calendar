import Link from 'next/link';
import SubPage from '@/weblap/components/SubPage';
import { LEGAL } from '@/weblap/lib/legalTexts';
import { LEGAL_PAGES } from '@/weblap/lib/legalPages';
import { withBase } from '@/weblap/lib/basePath';
import s from '@/weblap/fooldal.module.css';

// A jogi oldalak (ÁSZF, adatkezelési tájékoztató, impresszum), a jogi/*.md szövegekből (weblap/lib/legalTexts.js,
// scripts/jogi-szovegek.mjs). Hosszabb szövegnél tartalomjegyzék; a webcímek és az e-mail címek kattinthatók; a
// „Név: …” jellegű sorokban a címke kiemelve; az átnézőnek szóló [Javaslat: …] / [Kitöltendő: …] / [Ellenőrizendő: …]
// jelölések kiemelve (data-jogi-jeloles), hogy élesítés előtt egyiket se lehessen elnézni.

const slug = (text, i) => `${i + 1}-${text.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48)}`;

// webcím, www-cím és e-mail cím linkként; a többi szöveg marad
const LINK_RE = /(https?:\/\/[^\s,;)]+|www\.[a-z0-9.-]+\.[a-z]{2,}[^\s,;)]*|[\w.+-]+@[\w-]+(?:\.[\w-]+)+)/gi;
function Linked({ text }) {
  return text.split(LINK_RE).map((part, i) => {
    if (i % 2 === 0) return part;
    const clean = part.replace(/[.]+$/, '');
    const rest = part.slice(clean.length);
    const href = clean.includes('@') && !clean.startsWith('http') ? `mailto:${clean}` : clean.startsWith('www.') ? `https://${clean}` : clean;
    return <span key={i}><a className={s.textlink} href={href} {...(href.startsWith('http') ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>{clean}</a>{rest}</span>;
  });
}

// a szöveg az átnézőnek szóló jelölésekkel: [Javaslat] / [Javaslat: …] / [Kitöltendő: …] / [Ellenőrizendő: …]
const NOTE_RE = /(\[(?:Javaslat|Kitöltendő|Ellenőrizendő)(?::[^\]]*)?\])/g;
function Rich({ text }) {
  return text.split(NOTE_RE).map((part, i) => (i % 2
    ? <mark key={i} className={s.legalNote} data-jogi-jeloles={/^\[(\p{L}+)/u.exec(part)[1]}>{part.slice(1, -1)}</mark>
    : <Linked key={i} text={part} />));
}

// egy sor: „Címke: érték” (pl. „Székhely: 4024 Debrecen …”) esetén a címke kiemelve
function Line({ text }) {
  const m = /^([A-ZÁÉÍÓÖŐÚÜŰ][^:[\]]{1,40}):\s+(.+)$/.exec(text);
  if (m && text.length < 700) return <><b>{m[1]}:</b> <Rich text={m[2]} /></>;
  return <Rich text={text} />;
}

// bekezdés: a forrás egymás utáni sorai sortöréssel
function Para({ text }) {
  const lines = text.split('\n');
  return <p>{lines.map((l, i) => <span key={i}>{i > 0 && <br />}<Line text={l} /></span>)}</p>;
}

export default function LegalPage({ doc, content }) {
  const d = LEGAL[doc];
  const heads = d.blocks.map((b, i) => (b.t === 'h2' ? { id: slug(b.text, i), text: b.text } : null)).filter(Boolean);
  const others = LEGAL_PAGES.filter(p => p.key !== doc);
  return (
    <SubPage content={content}>
      <article className={`${s.section} ${s.legal}`} aria-labelledby="jogi-cim" data-jogi={doc}>
        <h1 id="jogi-cim" className={s.legalTitle}>{d.title}</h1>
        {heads.length >= 5 && (
          <nav className={s.legalToc} aria-label="Tartalom" data-tartalom>
            <h2 className={s.legalTocTitle}>Tartalom</h2>
            <ol>{heads.map(h => <li key={h.id}><a href={`#${h.id}`}>{h.text}</a></li>)}</ol>
          </nav>
        )}
        <div className={s.legalText}>
          {d.blocks.map((b, i) => {
            if (b.t === 'h2') return <h2 key={i} id={slug(b.text, i)}>{b.text}</h2>;
            if (b.t === 'h3') return <h3 key={i}>{b.text}</h3>;
            if (b.t === 'h4') return <h4 key={i}>{b.text}</h4>;
            if (b.t === 'ul') return <ul key={i}>{b.items.map((it, j) => <li key={j}><Line text={it} /></li>)}</ul>;
            return <Para key={i} text={b.text} />;
          })}
        </div>
        <nav className={s.legalMore} aria-label="Jogi információk">
          {others.map(p => <Link key={p.key} className={s.textlink} href={withBase(p.href)}>{p.label}</Link>)}
        </nav>
      </article>
    </SubPage>
  );
}
