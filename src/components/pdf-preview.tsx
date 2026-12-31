'use client';
import { useEffect, useRef, useState } from 'react';
import { Eye, ZoomOut, ZoomIn, AlertCircle, Loader2 } from 'lucide-react';
import { Button } from './ui';
import { errorText } from './api';
export function PdfPreview({
  revisionId,
  document,
  saving,
  sourceUrl,
}: {
  revisionId: string;
  document: 'cv' | 'letter';
  saving: boolean;
  sourceUrl?: string;
}) {
  const [pdf, setPdf] = useState<import('pdfjs-dist').PDFDocumentProxy>();
  const [error, setError] = useState('');
  const [warnings, setWarnings] = useState<string[]>([]);
  const [zoom, setZoom] = useState(1);
  const [width, setWidth] = useState(620);
  const [loading, setLoading] = useState(true);
  const container = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const observer = new ResizeObserver((entries) => setWidth(entries[0].contentRect.width));
    if (container.current) observer.observe(container.current);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    let disposed = false;
    let loadingTask: import('pdfjs-dist').PDFDocumentLoadingTask | undefined;
    const abort = new AbortController();
    setLoading(true);
    setError('');
    (async () => {
      try {
        const lib = await import('pdfjs-dist');
        lib.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
        const response = await fetch(sourceUrl || `/api/pdf/${revisionId}?document=${document}`, {
          signal: abort.signal,
        });
        if (!response.ok) {
          const body = await response.json();
          throw new Error(body.error);
        }
        const warningHeader = response.headers.get('X-PDF-Warnings');
        const buffer = await response.arrayBuffer();
        loadingTask = lib.getDocument({ data: buffer });
        const result = await loadingTask.promise;
        if (!disposed) {
          setPdf(result);
          setWarnings(warningHeader ? JSON.parse(decodeURIComponent(warningHeader)) : []);
          setLoading(false);
        }
      } catch (e) {
        if (!disposed) {
          setError(errorText(e));
          setLoading(false);
        }
      }
    })();
    return () => {
      disposed = true;
      abort.abort();
      loadingTask?.destroy();
    };
  }, [revisionId, document, sourceUrl]);
  return (
    <>
      <div className="preview-toolbar">
        <span>
          <Eye size={15} />
          {sourceUrl ? 'Document preview' : 'Live PDF preview'}
        </span>
        <div>
          <Button
            size="icon"
            variant="ghost"
            aria-label="Zoom out"
            disabled={zoom <= 0.6}
            onClick={() => setZoom((z) => Math.max(0.6, z - 0.1))}
          >
            <ZoomOut size={15} />
          </Button>
          <button className="zoom-reset" onClick={() => setZoom(1)}>
            {Math.round(zoom * 100)}%
          </button>
          <Button
            size="icon"
            variant="ghost"
            aria-label="Zoom in"
            disabled={zoom >= 1.6}
            onClick={() => setZoom((z) => Math.min(1.6, z + 0.1))}
          >
            <ZoomIn size={15} />
          </Button>
        </div>
      </div>
      <div className="pdf-scroll" ref={container}>
        {error ? (
          <div className="preview-error">
            <AlertCircle size={24} />
            <strong>Preview needs attention</strong>
            <p>{error}</p>
          </div>
        ) : loading ? (
          <div className="pdf-loading">
            <Loader2 size={24} className="spin" />
            <span>Preparing your document…</span>
          </div>
        ) : pdf ? (
          <div className="pdf-pages">
            {Array.from({ length: pdf.numPages }, (_, i) => (
              <PdfPage
                key={`${revisionId}-${document}-${i}`}
                pdf={pdf}
                pageNumber={i + 1}
                width={Math.min(680, Math.max(260, width - 68)) * zoom}
              />
            ))}
          </div>
        ) : null}
      </div>
      <div className="preview-footer">
        <span>
          {saving
            ? 'Preview updates after saving'
            : `${pdf?.numPages || '…'} ${(pdf?.numPages || 0) === 1 ? 'page' : 'pages'} · Actual export rendering`}
        </span>
        <span>PDF · English</span>
      </div>
      {warnings.length ? (
        <div className="preview-warnings">
          {warnings.map((w) => (
            <p key={w}>
              <AlertCircle size={14} />
              {w}
            </p>
          ))}
        </div>
      ) : null}
    </>
  );
}
function PdfPage({
  pdf,
  pageNumber,
  width,
}: {
  pdf: import('pdfjs-dist').PDFDocumentProxy;
  pageNumber: number;
  width: number;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const layerRef = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(width * 1.414);
  useEffect(() => {
    let cancelled = false;
    let task: import('pdfjs-dist').RenderTask | undefined;
    let layer: import('pdfjs-dist').TextLayer | undefined;
    (async () => {
      try {
        const page = await pdf.getPage(pageNumber);
        if (cancelled || !ref.current) return;
        const viewport = page.getViewport({ scale: width / page.getViewport({ scale: 1 }).width });
        setHeight(viewport.height);
        const canvas = ref.current;
        const dpr = window.devicePixelRatio || 1;
        canvas.width = viewport.width * dpr;
        canvas.height = viewport.height * dpr;
        canvas.style.width = `${viewport.width}px`;
        canvas.style.height = `${viewport.height}px`;
        task = page.render({
          canvas,
          viewport,
          transform: dpr === 1 ? undefined : [dpr, 0, 0, dpr, 0, 0],
        });
        await task.promise;
        if (cancelled || !layerRef.current) return;
        const lib = await import('pdfjs-dist');
        layerRef.current.replaceChildren();
        layerRef.current.style.setProperty('--scale-factor', String(viewport.scale));
        layer = new lib.TextLayer({
          textContentSource: await page.getTextContent(),
          container: layerRef.current,
          viewport,
        });
        await layer.render();
      } catch (e) {
        if (!cancelled && !(e instanceof Error && e.name === 'RenderingCancelledException'))
          console.warn('PDF page rendering failed.');
      }
    })();
    return () => {
      cancelled = true;
      task?.cancel();
      layer?.cancel();
    };
  }, [pdf, pageNumber, width]);
  return (
    <div className="pdf-paper" style={{ width, height }}>
      <canvas ref={ref} aria-label={`PDF page ${pageNumber}`} />
      <div ref={layerRef} className="pdf-text-layer" />
    </div>
  );
}
