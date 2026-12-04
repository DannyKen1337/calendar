import { Fragment } from 'react';
import { withBase } from '@/weblap/lib/basePath';
import { signLines, signWords, SIGN_TALL, SIGN_WIDE } from '@/weblap/lib/albumLayout';
import s from '@/weblap/album.module.css';

// Az album fejléce: a Tavern cégértáblája, rajta az esemény neve, alatta a dátum és a bolt. Láncon lógva belendül.
export default function AlbumSign({ title, plaque }) {
  const words = signWords(title);
  const wide = signLines(title, SIGN_WIDE), tall = signLines(title, SIGN_TALL);
  return (
    <div className={s.beam}>
      <div className={s.sign} style={{ '--wide-chars': Math.max(wide.chars, 6), '--wide-lines': wide.lines, '--tall-chars': Math.max(tall.chars, 5), '--tall-lines': tall.lines }} data-cegertabla>
        <span className={s.chain} aria-hidden="true" /><span className={s.chain} aria-hidden="true" />
        <picture>
          <source media="(max-width: 820px)" srcSet={withBase('/brand/cegertabla-magas.webp')} width={1500} height={653} />
          <img className={s.board} src={withBase('/brand/cegertabla.webp')} alt="" width={1500} height={403} fetchPriority="high" />
        </picture>
        <h1 id="album-cim" className={s.name}>
          <span><span>
            {words.map((w, i) => (
              <Fragment key={i}>
                {i > 0 && ' '}
                {wide.breaks.includes(i) && <br className={s.wideBreak} />}
                {tall.breaks.includes(i) && <br className={s.tallBreak} />}
                {w}
              </Fragment>
            ))}
          </span></span>
        </h1>
        {plaque && <p className={s.plaque}>{plaque}</p>}
      </div>
    </div>
  );
}
