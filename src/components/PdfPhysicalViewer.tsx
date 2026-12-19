import React, { useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfjsWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { Download, FileText, ZoomIn, ZoomOut } from 'lucide-react';
import { loadPdfBinary } from '../data/pdfStorage';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorker;

interface PdfPhysicalViewerProps {
  materiId: string;
  fileName?: string;
  fallbackText: string;
}

export const PdfPhysicalViewer: React.FC<PdfPhysicalViewerProps> = ({
  materiId,
  fileName,
  fallbackText,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'missing' | 'error'>('loading');
  const [pageCount, setPageCount] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);
  const [pdfBytes, setPdfBytes] = useState<ArrayBuffer | null>(null);

  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;
    setStatus('loading');
    setPdfBytes(null);
    setDownloadUrl(null);

    loadPdfBinary(materiId)
      .then((buf) => {
        if (!active) return;
        if (!buf) {
          setStatus('missing');
          return;
        }
        const blob = new Blob([buf], { type: 'application/pdf' });
        objectUrl = URL.createObjectURL(blob);
        setDownloadUrl(objectUrl);
        setPdfBytes(buf);
      })
      .catch(() => {
        if (active) setStatus('error');
      });

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [materiId]);

  useEffect(() => {
    if (!pdfBytes || !containerRef.current) return;
    let cancelled = false;
    const container = containerRef.current;
    container.innerHTML = '';

    const renderAllPages = async () => {
      try {
        setStatus('loading');
        const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(pdfBytes.slice(0)) }).promise;
        if (cancelled) return;
        setPageCount(pdf.numPages);

        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const containerWidth = Math.max(container.clientWidth - 24, 320);

        for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
          if (cancelled) return;
          const page = await pdf.getPage(pageNum);
          const unscaledViewport = page.getViewport({ scale: 1 });
          const fitScale = Math.min((containerWidth / unscaledViewport.width) * zoom, 2.5);
          const renderViewport = page.getViewport({ scale: fitScale * dpr });
          const displayViewport = page.getViewport({ scale: fitScale });

          const pageWrapper = document.createElement('div');
          pageWrapper.className =
            'bg-white rounded-lg shadow-lg overflow-hidden border border-stone-700 mx-auto';
          pageWrapper.style.width = `${Math.floor(displayViewport.width)}px`;
          pageWrapper.style.maxWidth = '100%';

          const pageBar = document.createElement('div');
          pageBar.className =
            'px-3 py-1 bg-stone-900 text-stone-300 text-[11px] font-mono flex items-center justify-between border-b border-stone-700';
          pageBar.textContent = `Halaman ${pageNum} / ${pdf.numPages}`;
          pageWrapper.appendChild(pageBar);

          const canvas = document.createElement('canvas');
          canvas.width = Math.floor(renderViewport.width);
          canvas.height = Math.floor(renderViewport.height);
          canvas.style.width = '100%';
          canvas.style.height = 'auto';
          canvas.style.display = 'block';
          pageWrapper.appendChild(canvas);

          container.appendChild(pageWrapper);

          const ctx = canvas.getContext('2d');
          if (ctx) {
            await page.render({
              canvas,
              canvasContext: ctx,
              viewport: renderViewport,
            }).promise;
          }
        }

        if (!cancelled) {
          setStatus('ready');
        }
      } catch {
        if (!cancelled) {
          setStatus('error');
        }
      }
    };

    renderAllPages();

    return () => {
      cancelled = true;
    };
  }, [pdfBytes, zoom]);

  if (status === 'missing') {
    return (
      <div className="space-y-3">
        <div className="p-3 rounded-lg bg-amber-950/40 border border-amber-800/60 text-xs text-amber-200">
          File PDF asli untuk materi lama ini tidak tersimpan di browser ini. Upload ulang file PDF jika ingin menampilkan layout visual aslinya; berikut teks isi materi:
        </div>
        <div className="bg-[#12100e] border border-stone-800 rounded-lg p-4 text-sm text-stone-200 whitespace-pre-wrap leading-relaxed">
          {fallbackText}
        </div>
      </div>
    );
  }

  if (status === 'error') {
    return (
      <div className="space-y-3">
        <div className="p-3 rounded-lg bg-red-950/40 border border-red-800 text-xs text-red-200">
          Gagal me-render halaman PDF asli. Menampilkan teks isi materi:
        </div>
        <div className="bg-[#12100e] border border-stone-800 rounded-lg p-4 text-sm text-stone-200 whitespace-pre-wrap leading-relaxed">
          {fallbackText}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 bg-[#12100e] border border-stone-800 rounded-lg px-3.5 py-2">
        <div className="flex items-center gap-2 text-xs text-stone-300">
          <FileText className="w-3.5 h-3.5 text-amber-400" />
          <span className="font-medium truncate max-w-[220px] sm:max-w-xs">
            {fileName || 'Dokumen PDF'}
          </span>
          {pageCount > 0 && (
            <span className="font-mono text-[11px] text-stone-500">({pageCount} hal)</span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.7, Number((z - 0.15).toFixed(2))))}
            title="Perkecil"
            className="p-1.5 bg-stone-800 hover:bg-stone-700 text-stone-200 rounded text-xs cursor-pointer"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <span className="font-mono text-[11px] text-stone-300 w-11 text-center tabular-nums">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(1.75, Number((z + 0.15).toFixed(2))))}
            title="Perbesar"
            className="p-1.5 bg-stone-800 hover:bg-stone-700 text-stone-200 rounded text-xs cursor-pointer"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>

          {downloadUrl && (
            <a
              href={downloadUrl}
              download={fileName || 'materi.pdf'}
              className="inline-flex items-center gap-1 ml-1 px-2.5 py-1.5 bg-amber-600 hover:bg-amber-500 text-stone-950 font-semibold text-xs rounded transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Unduh PDF</span>
            </a>
          )}
        </div>
      </div>

      {status === 'loading' && (
        <div className="py-10 text-center text-xs text-amber-300 animate-pulse">
          ⏳ Memuat tampilan fisik PDF asli...
        </div>
      )}

      <div
        ref={containerRef}
        className="bg-[#0b0a09] border border-stone-800 rounded-lg p-3 space-y-4 max-h-[62vh] overflow-y-auto"
      />
    </div>
  );
};
