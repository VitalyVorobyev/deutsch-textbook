import { useEffect, useRef } from 'react';
import { isRead, minReadMs } from '../../lib/discovery-read';
import { markDiscoveryRead } from '../../lib/store';

/**
 * A sentinel after the last block of an Entdecken piece. When it is in view and the page has been
 * open long enough for the text to have been read (`isRead`), the piece is recorded as read, so
 * Heute does not offer it again (ADR 0031). The decision is `isRead`'s; this island only wires the
 * observer and the clock: it checks when the sentinel's visibility changes, and once more when the
 * time bar is reached, so a piece whose end is already on screen is read after the wait.
 *
 * Nothing is shown — no button, no checkmark. A failed write is ignored: at worst the piece is
 * offered once more.
 */
export default function MarkRead({ pieceId, words }: { pieceId: string; words: number }) {
  const sentinel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = sentinel.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const openedAt = performance.now();
    let endInView = false;
    let done = false;
    const check = () => {
      if (done || !isRead({ endInView, elapsedMs: performance.now() - openedAt, words })) return;
      done = true;
      observer.disconnect();
      clearTimeout(timer);
      markDiscoveryRead(pieceId).catch(() => {});
    };
    const observer = new IntersectionObserver((entries) => {
      endInView = entries.some((entry) => entry.isIntersecting);
      check();
    });
    observer.observe(el);
    const timer = setTimeout(check, minReadMs(words));
    return () => {
      done = true;
      observer.disconnect();
      clearTimeout(timer);
    };
  }, [pieceId, words]);

  return <div ref={sentinel} aria-hidden="true" className="h-px" />;
}
