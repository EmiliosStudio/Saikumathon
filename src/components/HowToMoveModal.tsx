import React, { useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { ChevronLeft, ChevronRight, ExternalLink, FileText, X } from 'lucide-react';
import { TRANSLATIONS } from '../i18n/translations.ts';
import type { Lang } from '../i18n/translations.ts';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

interface HowToMoveModalProps {
  lang: Lang;
  onClose: () => void;
}

export const HowToMoveModal: React.FC<HowToMoveModalProps> = ({ lang, onClose }) => {
  const t = TRANSLATIONS[lang];
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const pdfDocRef = useRef<pdfjsLib.PDFDocumentProxy | null>(null);
  const renderTaskRef = useRef<pdfjsLib.RenderTask | null>(null);

  const [pageNum, setPageNum] = useState(1);
  const [numPages, setNumPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  const pdfPath =
    lang === 'es' ? './assets/manuales/manual_espanol.pdf' : './assets/manuales/manual_ingles.pdf';

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setErrorMsg('');
    setPageNum(1);

    const loadingTask = pdfjsLib.getDocument({ url: pdfPath });
    loadingTask.promise
      .then((doc) => {
        if (cancelled) {
          void loadingTask.destroy();
          return;
        }
        pdfDocRef.current = doc;
        setNumPages(doc.numPages);
        setLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setErrorMsg(t.info.pdfError);
        setLoading(false);
      });

    return () => {
      cancelled = true;
      if (renderTaskRef.current) {
        try {
          renderTaskRef.current.cancel();
        } catch {
          // Ignore cancel error
        }
      }
      pdfDocRef.current = null;
      void loadingTask.destroy();
    };
  }, [pdfPath, t.info.pdfError]);

  useEffect(() => {
    const doc = pdfDocRef.current;
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!doc || !canvas || !container || loading || errorMsg) return;

    let cancelled = false;
    (async () => {
      try {
        if (renderTaskRef.current) {
          renderTaskRef.current.cancel();
        }
        const page = await doc.getPage(pageNum);
        if (cancelled) return;
        const containerWidth = Math.max(280, container.clientWidth - 24);
        const unscaledViewport = page.getViewport({ scale: 1 });
        const baseScale = (containerWidth / unscaledViewport.width) * 0.96;
        const pixelRatio = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
        const viewport = page.getViewport({ scale: baseScale * pixelRatio });

        canvas.width = viewport.width;
        canvas.height = viewport.height;
        canvas.style.width = `${viewport.width / pixelRatio}px`;
        canvas.style.height = `${viewport.height / pixelRatio}px`;

        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        const task = page.render({ canvasContext: ctx, viewport, canvas });
        renderTaskRef.current = task;
        await task.promise;
      } catch (err) {
        if (
          err &&
          typeof err === 'object' &&
          'name' in err &&
          (err as { name: string }).name === 'RenderingCancelledException'
        ) {
          return;
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [pageNum, numPages, loading, errorMsg]);

  return (
    <div className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-3 sm:p-4">
      <div className="bg-[#1b1915] border border-white/15 rounded-xl max-w-3xl w-full max-h-[92vh] flex flex-col shadow-2xl">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/10">
          <h2 className="font-display font-bold tracking-tight text-lg sm:text-xl text-[#f5f2eb]">
            {t.info.howToTitle}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.info.closeBtn}
            className="p-2 rounded-lg text-neutral-300 hover:bg-white/10"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div
          ref={containerRef}
          className="flex-1 overflow-y-auto p-3 sm:p-5 flex flex-col items-center justify-start bg-[#12110e]"
        >
          {loading && (
            <p className="text-sm text-neutral-300 py-16 font-mono-num">{t.info.pdfLoading}</p>
          )}
          {errorMsg && (
            <p className="text-sm text-red-400 text-center py-8 px-4">{errorMsg}</p>
          )}
          {!errorMsg && (
            <canvas
              ref={canvasRef}
              data-testid="manual-pdf-canvas"
              className="rounded-lg shadow-xl max-w-full bg-white"
            />
          )}
        </div>

        <div className="px-5 py-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-3 bg-[#1b1915] rounded-b-xl">
          <div className="flex items-center gap-3 mx-auto sm:mx-0">
            <button
              type="button"
              onClick={() => setPageNum((p) => Math.max(1, p - 1))}
              disabled={pageNum <= 1 || loading}
              aria-label="Página anterior"
              className="inline-flex items-center justify-center w-9 h-9 rounded-lg bg-[#25221b] hover:bg-white/10 border border-white/15 text-[#f5f2eb] disabled:opacity-35"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span
              data-testid="pdf-page-info"
              className="font-mono-num text-sm text-[#f5f2eb] min-w-[64px] text-center"
            >
              {loading ? '— / —' : `${pageNum} / ${numPages}`}
            </span>
            <button
              type="button"
              onClick={() => setPageNum((p) => Math.min(numPages, p + 1))}
              disabled={pageNum >= numPages || loading}
              aria-label="Página siguiente"
              className="inline-flex items-center justify-center w-9 h-9 rounded-lg bg-[#25221b] hover:bg-white/10 border border-white/15 text-[#f5f2eb] disabled:opacity-35"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <a
            href={pdfPath}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#3d3a28] hover:bg-[#4e4a33] text-xs font-medium text-[#f5f2eb] border border-white/15 whitespace-nowrap"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>{t.info.downloadPdf}</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </div>
    </div>
  );
};
