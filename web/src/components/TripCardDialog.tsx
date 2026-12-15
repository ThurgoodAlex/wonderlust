import { useEffect, useRef, useState, type ReactNode } from 'react';
import { cardPages, layoutCard, type CardPage } from '../card/layout';
import type { CardModel } from '../card/model';
import { canvasMeasure, canvasToPng, cardFileName, drawCard, loadCardFonts } from '../card/render';

interface Props {
  readonly model: CardModel;
  readonly onClose: () => void;
  /** More ways to share, under the card (share links). */
  readonly children?: ReactNode;
}

/** Preview and export the trip's cards as PNGs (PRD US-017): a cover plus one per day. */
export function TripCardDialog({ model, onClose, children }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const pages = cardPages(model);
  const [pageIndex, setPageIndex] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const page: CardPage = pages[pageIndex] ?? { kind: 'cover' };

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  useEffect(() => {
    const el = canvas.current;
    const ctx = el?.getContext('2d');
    if (!el || !ctx) return;
    let cancelled = false;
    void loadCardFonts()
      .catch(() => undefined)
      .then(() => {
        if (cancelled) return;
        const shown = cardPages(model)[pageIndex] ?? { kind: 'cover' };
        const card = layoutCard(model, shown, canvasMeasure(ctx));
        el.width = card.width;
        el.height = card.height;
        drawCard(ctx, card);
      });
    return () => {
      cancelled = true;
    };
  }, [model, pageIndex]);

  const fileName = cardFileName(model.title, pageName(page));
  const png = async () => {
    if (!canvas.current) throw new Error('The card is not ready yet');
    return canvasToPng(canvas.current);
  };

  const download = async () => {
    try {
      const url = URL.createObjectURL(await png());
      const link = document.createElement('a');
      link.href = url;
      link.download = fileName;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const file = typeof File === 'undefined' ? null : new File([], fileName, { type: 'image/png' });
  const canShare = Boolean(file && navigator.canShare?.({ files: [file] }));
  const share = async () => {
    try {
      const shared = new File([await png()], fileName, { type: 'image/png' });
      await navigator.share({ files: [shared], title: model.title });
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return;
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <dialog
      ref={dialog}
      aria-label="Trip card"
      className="m-auto max-h-[96dvh] w-[min(36rem,96vw)] rounded-xl bg-white p-0 shadow-2xl backdrop:bg-stone-900/50"
      onClose={onClose}
    >
      <div className="flex items-center gap-2 border-b border-stone-200 px-4 py-3">
        <h2 className="font-semibold text-stone-900">Trip card</h2>
        <button
          type="button"
          aria-label="Close"
          className="ml-auto rounded px-2 py-1 text-stone-500 hover:bg-stone-100"
          onClick={() => dialog.current?.close()}
        >
          ✕
        </button>
      </div>
      <div className="space-y-3 p-4">
        <div role="tablist" aria-label="Card" className="flex flex-wrap gap-1">
          {pages.map((p, i) => (
            <button
              key={pageName(p)}
              type="button"
              role="tab"
              aria-selected={i === pageIndex}
              className={`rounded-full px-3 py-1 text-xs font-medium ${
                i === pageIndex
                  ? 'bg-teal-700 text-white'
                  : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
              }`}
              onClick={() => setPageIndex(i)}
            >
              {p.kind === 'cover' ? 'Cover' : `Day ${p.dayIndex + 1}`}
            </button>
          ))}
        </div>
        <canvas
          ref={canvas}
          aria-label={`Trip card, ${pageName(page)}`}
          className="mx-auto block h-auto max-h-[62dvh] w-auto max-w-full rounded shadow-md"
        />
        {error && <p className="text-sm text-red-700">{error}</p>}
        <div className="flex items-center gap-2">
          <p className="text-xs text-stone-500">1080 × 1350 PNG, made on this device.</p>
          {canShare && (
            <button
              type="button"
              className="ml-auto rounded-md border border-stone-300 px-3 py-1.5 text-sm font-medium text-stone-700 hover:bg-stone-50"
              onClick={() => void share()}
            >
              Share
            </button>
          )}
          <button
            type="button"
            className={`${canShare ? '' : 'ml-auto '}rounded-md bg-teal-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-teal-800`}
            onClick={() => void download()}
          >
            Download PNG
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

function pageName(page: CardPage): string {
  return page.kind === 'cover' ? 'cover' : `day ${page.dayIndex + 1}`;
}
