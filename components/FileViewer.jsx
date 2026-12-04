"use client";
import { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { CloseOutlined, DownloadOutlined, ZoomInOutlined, ZoomOutOutlined } from '@ant-design/icons';
import s from './FileViewer.module.css';

const PdfPages = dynamic(() => import('./PdfPages'), { ssr: false, loading: () => <p role="status">Megnyitás…</p> });
const ZOOMS = [1, 1.5, 2, 3];
const TEXT = /\.(txt|csv|ics|vcf|log|md|json|xml)$/i;
// Mi nyílik meg az oldalon: kép, PDF és egyszerű szöveg; a többi (pl. Word, Excel) csak letölthető
export const viewKind = (f) => (f.kind !== 'file' ? f.kind : TEXT.test(f.filename) && f.size < 2e6 ? 'text' : null);

// Egy fájl megnyitása az oldalon, teljes képernyőn. file: { filename, size, type, kind }, url: a tartalma, saveUrl: a letöltése
export default function FileViewer({ file, url, saveUrl, onClose }) {
  const dialog = useRef(null);
  const [zoom, setZoom] = useState(0);
  const [error, setError] = useState('');
  const kind = viewKind(file);
  useEffect(() => { const d = dialog.current; d.showModal(); return () => d.close(); }, []);
  return (
    <dialog ref={dialog} className={s.viewer} aria-label={file.filename} onCancel={(e) => { e.preventDefault(); onClose(); }} data-melleklet-nagyban={kind}>
      <header>
        <b>{file.filename}</b>
        {kind !== 'text' && !error && <button type="button" onClick={() => setZoom(z => z - 1)} disabled={zoom === 0} aria-label="Kicsinyítés"><ZoomOutOutlined /></button>}
        {kind !== 'text' && !error && <button type="button" onClick={() => setZoom(z => z + 1)} disabled={zoom === ZOOMS.length - 1} aria-label="Nagyítás"><ZoomInOutlined /></button>}
        <a href={saveUrl} aria-label="Letöltés" title="Letöltés"><DownloadOutlined /></a>
        <button type="button" onClick={onClose} aria-label="Bezárás"><CloseOutlined /></button>
      </header>
      <div className={s.body} tabIndex={0}>
        {error ? <p role="alert">{error}</p>
          : kind === 'pdf' ? <PdfPages url={url} zoom={ZOOMS[zoom]} onError={setError} />
            : kind === 'text' ? <TextFile url={url} onError={setError} />
              : <ImageFile file={file} url={url} zoom={ZOOMS[zoom]} onError={setError} />}
      </div>
    </dialog>
  );
}

// A HEIC-képet (iPhone) csak a Safari ismeri: máshol megnyitáskor átalakítjuk
function ImageFile({ file, url, zoom, onError }) {
  const [src, setSrc] = useState(url);
  const tried = useRef(false);
  const made = useRef(null);
  useEffect(() => () => { if (made.current) URL.revokeObjectURL(made.current); }, []);
  const convert = async () => {
    if (tried.current || file.type !== 'image/heic') { onError('Ez a kép itt nem jeleníthető meg. Töltsd le.'); return; }
    tried.current = true;
    try {
      const [{ default: heic2any }, blob] = await Promise.all([import('heic2any'), fetch(url).then(r => r.blob())]);
      const out = await heic2any({ blob, toType: 'image/jpeg', quality: 0.88 });
      made.current = URL.createObjectURL(Array.isArray(out) ? out[0] : out);
      setSrc(made.current);
    } catch { onError('Ez a kép itt nem jeleníthető meg. Töltsd le.'); }
  };
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt={file.filename} onError={convert} className={zoom === 1 ? s.fit : undefined} style={zoom === 1 ? undefined : { width: `${zoom * 100}%` }} />;
}

function TextFile({ url, onError }) {
  const [text, setText] = useState(null);
  const fail = useRef(onError);
  useEffect(() => { fail.current = onError; });
  useEffect(() => {
    let alive = true;
    fetch(url).then(r => (r.ok ? r.arrayBuffer() : Promise.reject(new Error('hiba')))).then((buf) => {
      let t;
      // a régi magyar programok nem UTF-8-ban mentenek
      try { t = new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { t = new TextDecoder('windows-1250').decode(buf); }
      if (alive) setText(t);
    }).catch(() => { if (alive) fail.current('Most nem sikerült megnyitni. Próbáld újra.'); });
    return () => { alive = false; };
  }, [url]);
  return text === null ? <p role="status">Megnyitás…</p> : <pre>{text}</pre>;
}
