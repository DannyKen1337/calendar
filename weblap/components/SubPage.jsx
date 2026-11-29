import { displayFont, textFont } from '@/weblap/lib/fonts';
import { navProps } from '@/weblap/lib/site';
import { withBase } from '@/weblap/lib/basePath';
import SiteNav from '@/weblap/components/SiteNav';
import Link from 'next/link';
import { LEGAL_PAGES } from '@/weblap/lib/legalPages';
import s from '@/weblap/fooldal.module.css';

// Az aloldalak (Hírek) kerete: a főoldal fejléce (balra a cégér, a gyorsgombok a főoldal részeire visznek) és stílusa.
// preview: { bar, base } az előnézetben (a sáv, és hogy a linkek az előnézet főoldalára vigyenek)
// current: melyik külön oldal ez (a menüpontja kiemelve)
export default function SubPage({ content, preview = null, current = null, children }) {
  return (
    <div className={`${displayFont.variable} ${textFont.variable} ${s.page} ${s.subPage} ${preview ? s.withPreview : ''}`}>
      {preview?.bar}
      <SiteNav home={false} homeHref={withBase(preview?.base || '/')} {...navProps(content, { base: preview?.base || '', current })} />
      <main>{children}</main>
      <footer className={s.subFoot}>
        <nav aria-label="Jogi információk" data-jogi-linkek style={{ display: 'contents' }}>{LEGAL_PAGES.map(p => <Link key={p.key} href={withBase(p.href)}>{p.label}</Link>)}</nav>
      </footer>
    </div>
  );
}
