"use client";
import { useEffect, useRef, useState } from 'react';
import { DownloadOutlined, FileOutlined, FilePdfOutlined, FileTextOutlined, PictureOutlined } from '@ant-design/icons';
import FileViewer, { viewKind } from './FileViewer';
import s from './MailAttachments.module.css';

const size = (n) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
const ICONS = { image: PictureOutlined, pdf: FilePdfOutlined, text: FileTextOutlined };

// Egy levél mellékletei: a kép, a PDF és a szöveg itt, az oldalon nyílik meg (FileViewer), a többi letölthető.
// query: melyik levélé (id=… vagy szal=…&uzenet=…, app/api/inbox/melleklet); names: a már ismert fájlnevek
// (ha a fájl nem érhető el, legalább a neve látsszon); onText: a nagy levél utólag beolvasott szövege ('' ha nincs)
export default function MailAttachments({ query, names = [], onText }) {
  const [data, setData] = useState(null); // { attachments } | { error }
  const [open, setOpen] = useState(null); // a megnyitott fájl sorszáma
  const [noThumb, setNoThumb] = useState([]);
  const text = useRef(onText);
  useEffect(() => { text.current = onText; });
  const href = (n, extra = '') => `/api/inbox/melleklet?${query}&n=${n}${extra}`;

  useEffect(() => {
    let alive = true;
    fetch(`/api/inbox/melleklet?${query}`).then(r => r.json().then(j => ({ ok: r.ok, j })))
      .then(({ ok, j }) => { if (!alive) return; setData(ok ? j : { error: j.error }); text.current?.((ok && j.text) || ''); })
      .catch(() => { if (alive) { setData({ error: 'Hálózati hiba. Próbáld újra.' }); text.current?.(''); } });
    return () => { alive = false; };
  }, [query]);

  const known = names.length > 0 && <><b>{names.join(', ')}</b><br /></>;
  if (!data) return <p className={s.note} role="status" data-mellekletek="tolt">{known}Mellékletek betöltése…</p>;
  if (data.error) return <p className={s.note} role="status" data-mellekletek="hiba">{known}{data.error}</p>;
  if (data.tooBig) return <p className={s.note} data-mellekletek="nagy">A melléklet túl nagy, a postafiókban nyitható meg.</p>;
  if (!data.attachments.length) return null;
  return (
    <div className={s.wrap} data-mellekletek={data.attachments.length}>
      <ul>
        {data.attachments.map((f, n) => {
          const kind = viewKind(f);
          const Icon = ICONS[kind] || FileOutlined;
          const body = (
            <>
              {kind === 'image' && !noThumb.includes(n)
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={href(n, '&kicsi=1')} alt="" loading="lazy" onError={() => setNoThumb(v => [...v, n])} />
                : <span className={s.icon} data-tipus={kind}><Icon aria-hidden="true" /></span>}
              <span className={s.name}><b>{f.filename}</b><small>{size(f.size)}{kind ? '' : ' · csak letölthető'}</small></span>
            </>
          );
          return (
            <li key={n}>
              {kind
                ? <button type="button" onClick={() => setOpen(n)} aria-label={`${f.filename} megnyitása`} data-melleklet={kind}>{body}</button>
                : <a href={href(n, '&letolt=1')} aria-label={`${f.filename} letöltése`} data-melleklet="file">{body}</a>}
              <a className={s.save} href={href(n, '&letolt=1')} aria-label={`${f.filename} letöltése`} title="Letöltés"><DownloadOutlined /></a>
            </li>
          );
        })}
      </ul>
      {open !== null && <FileViewer file={data.attachments[open]} url={href(open)} saveUrl={href(open, '&letolt=1')} onClose={() => setOpen(null)} />}
    </div>
  );
}
