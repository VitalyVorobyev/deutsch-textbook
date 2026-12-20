import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';

/**
 * A hint that opens on hover, on keyboard focus and on tap.
 *
 * The native `title` attribute does none of the last two, and the desktop shell's webview
 * shows no `title` tooltip at all, so a figure explained only by one is unexplained there.
 * The text is in the DOM for a screen reader; the trigger is focusable so a tap opens it.
 */
export function Tip({
  text,
  className = '',
  align = 'right',
  children,
}: {
  text: string;
  className?: string;
  /** which edge of the trigger the bubble hangs from; pick the side with room */
  align?: 'left' | 'right';
  children: ReactNode;
}) {
  return (
    <span tabIndex={0} className={`group/tip relative cursor-help outline-none ${className}`}>
      <span className="rounded-sm group-focus-visible/tip:outline-2 group-focus-visible/tip:outline-amber-500">
        {children}
      </span>
      <span
        role="tooltip"
        className={`pointer-events-none absolute top-full z-30 mt-1 hidden w-60 whitespace-normal rounded-md bg-stone-800 px-2.5 py-1.5 text-left text-xs font-normal normal-case leading-snug tracking-normal text-white shadow-lg group-hover/tip:block group-focus/tip:block dark:bg-stone-100 dark:text-stone-900 ${align === 'right' ? 'right-0' : 'left-0'}`}
      >
        {text}
      </span>
    </span>
  );
}

/** Devices where hovering is real: a mouse or trackpad, never a finger or a pen. */
const HOVER_QUERY = '(hover: hover) and (pointer: fine)';
/** Distance kept between the bubble and the viewport edge, in px. */
const EDGE = 8;

/**
 * A "?" that explains what sits beside it, for text that is help rather than content.
 *
 * Unlike `Tip`, it is a button, so a tap opens it on a phone or an iPad and a second tap or a tap
 * elsewhere closes it; a mouse also opens it on hover. Its hit area is 44 px square on every
 * device while it takes 20 px of the line (negative margins), and the bubble is moved inside the
 * viewport when it would run off an edge.
 */
export function HelpTip({
  label,
  children,
  className = '',
}: {
  /** the button's accessible name */
  label: string;
  children: ReactNode;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  // Opened by a click or tap: hover leaving does not close it.
  const pinned = useRef(false);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const rootRef = useRef<HTMLSpanElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const panelId = useId();

  function close() {
    pinned.current = false;
    setOpen(false);
  }

  useEffect(() => () => clearTimeout(closeTimer.current), []);

  useEffect(() => {
    if (!open) return;
    function onDown(e: PointerEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) close();
    }
    function onKey(e: KeyboardEvent) {
      if (e.key !== 'Escape') return;
      // Stopped here, so a window-level Escape handler (a menu around it) does not fire too.
      e.stopPropagation();
      close();
      buttonRef.current?.focus();
    }
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', close);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', close);
    };
  }, [open]);

  // Centred under the "?", then clamped into the viewport; above it when there is no room below.
  // Written straight to the element before the browser paints, so the bubble never shows unplaced.
  useLayoutEffect(() => {
    const root = rootRef.current?.getBoundingClientRect();
    const panel = panelRef.current;
    if (!open || !root || !panel) return;
    const vw = document.documentElement.clientWidth;
    const width = panel.offsetWidth;
    const centred = root.left + root.width / 2 - width / 2;
    const left = Math.min(Math.max(centred, EDGE), Math.max(EDGE, vw - EDGE - width));
    const height = panel.offsetHeight;
    const above =
      root.bottom + EDGE + height > window.innerHeight - EDGE && root.top - EDGE - height > EDGE;
    panel.style.left = `${left - root.left}px`;
    panel.style.top = above ? 'auto' : 'calc(100% + 0.5rem)';
    panel.style.bottom = above ? 'calc(100% + 0.5rem)' : 'auto';
  }, [open]);

  const hoverable = () => typeof matchMedia === 'function' && matchMedia(HOVER_QUERY).matches;

  return (
    <span
      ref={rootRef}
      className={`relative inline-flex items-center ${className}`}
      onPointerEnter={(e) => {
        if (e.pointerType !== 'mouse' || !hoverable()) return;
        clearTimeout(closeTimer.current);
        setOpen(true);
      }}
      onPointerLeave={(e) => {
        if (e.pointerType !== 'mouse' || pinned.current) return;
        // A grace period, so the pointer can cross the gap onto the bubble.
        closeTimer.current = setTimeout(close, 150);
      }}
    >
      <button
        ref={buttonRef}
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => {
          clearTimeout(closeTimer.current);
          if (open && pinned.current) close();
          else {
            pinned.current = true;
            setOpen(true);
          }
        }}
        className="group/help -m-3 inline-flex h-11 w-11 shrink-0 cursor-help items-center justify-center rounded-full outline-none"
      >
        <span
          aria-hidden="true"
          className={`inline-flex h-5 w-5 items-center justify-center rounded-full border text-[11px] leading-none font-semibold transition-colors group-focus-visible/help:outline-2 group-focus-visible/help:outline-amber-500 ${
            open
              ? 'border-amber-500 text-amber-700 dark:text-amber-400'
              : 'border-stone-300 text-stone-400 group-hover/help:border-amber-500 group-hover/help:text-amber-700 dark:border-stone-600 dark:group-hover/help:text-amber-400'
          }`}
        >
          ?
        </span>
      </button>
      <div
        ref={panelRef}
        id={panelId}
        hidden={!open}
        className="absolute top-full left-0 z-30 w-72 max-w-[calc(100vw-1rem)] whitespace-normal rounded-md bg-stone-800 px-3 py-2 text-left text-xs font-normal normal-case leading-snug tracking-normal text-stone-100 shadow-lg dark:bg-stone-100 dark:text-stone-800"
      >
        {children}
      </div>
    </span>
  );
}
