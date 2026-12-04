"use client";
import { useEffect, useRef, useState } from 'react';
import { getDocument, GlobalWorkerOptions, version } from 'pdfjs-dist/legacy/build/pdf.min.mjs';

// Egy PDF oldalai egymás alatt, a böngésző saját megjelenítője nélkül (telefonon az nem működik az oldalon belül).
// A segédfájlok a public/pdf mappában vannak (scripts/pdf-fajlok.mjs). Csak a FileViewer tölti be, megnyitáskor.
GlobalWorkerOptions.workerSrc = `/pdf/pdf.worker.min.js?v=${version}`;

export default function PdfPages({ url, zoom, onError }) {
  const [pages, setPages] = useState(null); // [{ page, ratio }]
  const fail = useRef(onError);
  useEffect(() => { fail.current = onError; });
  useEffect(() => {
    let alive = true;
    const task = getDocument({ url, disableRange: true, disableStream: true, wasmUrl: '/pdf/wasm/', standardFontDataUrl: '/pdf/standard_fonts/', enableXfa: false });
    (async () => {
      const doc = await task.promise;
      const list = [];
      for (let i = 1; i <= doc.numPages; i++) {
        const page = await doc.getPage(i);
        const v = page.getViewport({ scale: 1 });
        list.push({ page, ratio: v.height / v.width });
      }
      if (alive) setPages(list);
    })().catch((err) => { if (alive) fail.current(err?.name === 'PasswordException' ? 'Ez a PDF jelszóval védett, itt nem nyitható meg. Töltsd le.' : 'Ez a PDF itt nem jeleníthető meg. Töltsd le.'); });
    return () => { alive = false; task.destroy().catch(() => {}); };
  }, [url]);
  if (!pages) return <p role="status">Megnyitás…</p>;
  return <div data-pdf-oldalak={pages.length} style={{ width: `calc(min(100%, 900px) * ${zoom})` }}>{pages.map((p, i) => <Page key={i} n={i + 1} total={pages.length} zoom={zoom} {...p} />)}</div>;
}

// Egy oldal: csak akkor rajzolja ki, amikor a közelébe görgetünk (sokoldalas PDF-nél a memória miatt)
function Page({ page, ratio, n, total, zoom }) {
  const canvas = useRef(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => setNear(e.isIntersecting), { rootMargin: '100% 0px' });
    io.observe(canvas.current);
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    const el = canvas.current;
    if (!near) return undefined;
    const base = page.getViewport({ scale: 1 });
    // élesen a kijelző felbontásán, de legfeljebb 12 millió képpont (a telefonok korlátja miatt)
    const scale = Math.min((el.clientWidth * (window.devicePixelRatio || 1)) / base.width, Math.sqrt(12e6 / (base.width * base.height)));
    const viewport = page.getViewport({ scale });
    el.width = Math.floor(viewport.width); el.height = Math.floor(viewport.height);
    const job = page.render({ canvas: el, viewport });
    job.promise.then(() => { el.dataset.kesz = '1'; }).catch(() => {});
    return () => { job.cancel(); el.width = 0; el.height = 0; delete el.dataset.kesz; };
  }, [near, page, zoom]);
  return <canvas ref={canvas} role="img" aria-label={`${n}. oldal, összesen ${total}`} style={{ aspectRatio: `1 / ${ratio}` }} />;
}
