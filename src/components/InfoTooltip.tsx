import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { Info, X } from 'lucide-react';
import type { EducationEntry } from '../ta/education';
import { useViewport } from '../hooks/useViewport';

export type TooltipPlacement = 'left' | 'right' | 'top' | 'bottom';

interface InfoTooltipProps {
  entry: EducationEntry;
  placement?: TooltipPlacement;
  trigger?: 'label' | 'icon';
  iconVisibility?: 'always' | 'group-hover';
  className?: string;
  children?: ReactNode;
}

const ACTIVE_EVENT = 'pulseta:info-tooltip-open';
const OPEN_DELAY_MS = 300;
const CLOSE_GRACE_MS = 120;
const GAP_PX = 8;
const VIEWPORT_PAD_PX = 8;

interface Coords {
  top: number;
  left: number;
  ready: boolean;
}

function computePosition(
  triggerRect: DOMRect,
  popWidth: number,
  popHeight: number,
  preferred: TooltipPlacement,
): { top: number; left: number } {
  const vw = window.innerWidth;
  const vh = window.innerHeight;

  const fits = (side: TooltipPlacement): boolean => {
    switch (side) {
      case 'left':
        return triggerRect.left - GAP_PX - popWidth >= VIEWPORT_PAD_PX;
      case 'right':
        return triggerRect.right + GAP_PX + popWidth <= vw - VIEWPORT_PAD_PX;
      case 'top':
        return triggerRect.top - GAP_PX - popHeight >= VIEWPORT_PAD_PX;
      case 'bottom':
        return triggerRect.bottom + GAP_PX + popHeight <= vh - VIEWPORT_PAD_PX;
    }
  };

  const opposite: Record<TooltipPlacement, TooltipPlacement> = {
    left: 'right',
    right: 'left',
    top: 'bottom',
    bottom: 'top',
  };

  const fallbackOrder: TooltipPlacement[] = [
    preferred,
    opposite[preferred],
    'bottom',
    'top',
    'left',
    'right',
  ];
  const side = fallbackOrder.find(fits) ?? preferred;

  let top = 0;
  let left = 0;

  if (side === 'left') {
    left = triggerRect.left - GAP_PX - popWidth;
    top = triggerRect.top + triggerRect.height / 2 - popHeight / 2;
  } else if (side === 'right') {
    left = triggerRect.right + GAP_PX;
    top = triggerRect.top + triggerRect.height / 2 - popHeight / 2;
  } else if (side === 'top') {
    left = triggerRect.left;
    top = triggerRect.top - GAP_PX - popHeight;
  } else {
    left = triggerRect.left;
    top = triggerRect.bottom + GAP_PX;
  }

  // Clamp strictly inside viewport bounds
  left = Math.max(VIEWPORT_PAD_PX, Math.min(left, vw - popWidth - VIEWPORT_PAD_PX));
  top = Math.max(VIEWPORT_PAD_PX, Math.min(top, vh - popHeight - VIEWPORT_PAD_PX));

  return { top, left };
}

export function InfoTooltip({
  entry,
  placement = 'left',
  trigger = 'label',
  iconVisibility = 'always',
  className = '',
  children,
}: InfoTooltipProps) {
  const id = useId();
  const { isMobile, isTouch } = useViewport();
  const useSheet = isMobile || isTouch;
  const triggerRef = useRef<HTMLElement | null>(null);
  const popRef = useRef<HTMLDivElement | null>(null);
  const openTimerRef = useRef<number | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const pinnedRef = useRef(false);

  const [open, setOpen] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [coords, setCoords] = useState<Coords>({ top: -9999, left: -9999, ready: false });

  pinnedRef.current = pinned;

  const clearTimers = useCallback(() => {
    if (openTimerRef.current != null) {
      window.clearTimeout(openTimerRef.current);
      openTimerRef.current = null;
    }
    if (closeTimerRef.current != null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  const closeImmediately = useCallback(() => {
    clearTimers();
    setPinned(false);
    setOpen(false);
    setCoords((prev) => (prev.ready ? { ...prev, ready: false } : prev));
  }, [clearTimers]);

  const showNow = useCallback(
    (shouldPin = false) => {
      clearTimers();
      window.dispatchEvent(new CustomEvent(ACTIVE_EVENT, { detail: id }));
      if (shouldPin) setPinned(true);
      setOpen(true);
    },
    [clearTimers, id],
  );

  const scheduleOpen = useCallback(() => {
    if (useSheet) return;
    if (open) {
      if (closeTimerRef.current != null) {
        window.clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
      return;
    }
    clearTimers();
    openTimerRef.current = window.setTimeout(() => {
      openTimerRef.current = null;
      window.dispatchEvent(new CustomEvent(ACTIVE_EVENT, { detail: id }));
      setOpen(true);
    }, OPEN_DELAY_MS);
  }, [clearTimers, id, open, useSheet]);

  const scheduleClose = useCallback(() => {
    if (useSheet || pinnedRef.current) return;
    if (openTimerRef.current != null) {
      window.clearTimeout(openTimerRef.current);
      openTimerRef.current = null;
    }
    if (closeTimerRef.current != null) window.clearTimeout(closeTimerRef.current);
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null;
      if (!pinnedRef.current) {
        setOpen(false);
        setCoords((prev) => (prev.ready ? { ...prev, ready: false } : prev));
      }
    }, CLOSE_GRACE_MS);
  }, [useSheet]);

  // Coordinate single active tooltip across the entire app
  useEffect(() => {
    const onOtherOpen = (e: Event) => {
      const detail = (e as CustomEvent<string>).detail;
      if (detail !== id) closeImmediately();
    };
    window.addEventListener(ACTIVE_EVENT, onOtherOpen);
    return () => {
      window.removeEventListener(ACTIVE_EVENT, onOtherOpen);
      clearTimers();
    };
  }, [id, closeImmediately, clearTimers]);

  // Dismiss on scroll / resize / Escape / outside pointerdown while open
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') closeImmediately();
    };
    if (useSheet) {
      window.addEventListener('keydown', onKeyDown);
      return () => {
        window.removeEventListener('keydown', onKeyDown);
      };
    }
    const onScrollOrResize = () => closeImmediately();
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target) || popRef.current?.contains(target)) return;
      closeImmediately();
    };
    window.addEventListener('scroll', onScrollOrResize, { capture: true, passive: true });
    window.addEventListener('resize', onScrollOrResize, { passive: true });
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      window.removeEventListener('scroll', onScrollOrResize, { capture: true });
      window.removeEventListener('resize', onScrollOrResize);
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [open, useSheet, closeImmediately]);

  // Measure and clamp popover inside viewport
  useLayoutEffect(() => {
    if (!open || useSheet || !triggerRef.current || !popRef.current) return;
    const tRect = triggerRef.current.getBoundingClientRect();
    const pRect = popRef.current.getBoundingClientRect();
    const pos = computePosition(tRect, pRect.width || 264, pRect.height || 120, placement);
    setCoords({ top: pos.top, left: pos.left, ready: true });
  }, [open, useSheet, placement, entry.title, entry.what, entry.howToRead, entry.signalRule]);

  const handleClick = (e: ReactMouseEvent) => {
    e.stopPropagation();
    if (open && pinned) {
      closeImmediately();
    } else {
      showNow(true);
    }
  };

  const handleKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      e.stopPropagation();
      if (open && pinned) closeImmediately();
      else showNow(true);
    } else if (e.key === 'Escape' && open) {
      e.stopPropagation();
      closeImmediately();
    }
  };

  const handleFocus = () => {
    // Only auto-open on keyboard focus-visible to avoid distracting mouse-down flicker
    if (triggerRef.current?.matches(':focus-visible')) {
      showNow(false);
    }
  };

  const handleBlur = () => {
    if (!pinnedRef.current) scheduleClose();
  };

  const popover =
    open &&
    createPortal(
      useSheet ? (
        <>
          <div
            className="fixed inset-0 z-[130] bg-black/45 backdrop-blur-[1px]"
            onClick={(e) => {
              e.stopPropagation();
              closeImmediately();
            }}
          />
          <div
            ref={popRef}
            role="dialog"
            aria-modal="true"
            aria-label={entry.title}
            onClick={(e) => e.stopPropagation()}
            onPointerDown={(e) => e.stopPropagation()}
            className="fixed inset-x-0 bottom-0 z-[131] rounded-t-2xl bg-surface border-t border-border-strong shadow-2xl p-4 pb-safe max-h-[80dvh] overflow-y-auto text-left"
          >
            <div className="w-10 h-1 rounded-full bg-border-strong mx-auto mb-3" />
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center flex-wrap gap-2">
                  <div className="text-sm font-semibold text-fg leading-tight">{entry.title}</div>
                  {entry.badge && (
                    <span className="shrink-0 text-[10px] font-mono uppercase tracking-wide px-1.5 py-0.5 rounded bg-surface-2 text-fg-subtle border border-border/60">
                      {entry.badge}
                    </span>
                  )}
                </div>
              </div>
              <button
                type="button"
                aria-label="Close"
                onClick={(e) => {
                  e.stopPropagation();
                  closeImmediately();
                }}
                className="w-9 h-9 -mt-1 -mr-1 rounded-lg flex items-center justify-center text-fg-muted hover:text-fg hover:bg-surface-hover shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-[13px] leading-relaxed text-fg-muted mt-2">{entry.what}</p>
            <div className="mt-3 pt-3 border-t border-border/70">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-fg-subtle">
                How to read
              </div>
              <p className="text-[13px] leading-relaxed text-fg/90 mt-1">{entry.howToRead}</p>
            </div>
            {entry.signalRule && (
              <div className="mt-3 px-3 py-2 rounded-lg bg-surface-2/80 border border-border/60 text-xs font-mono leading-relaxed text-fg-subtle">
                {entry.signalRule}
              </div>
            )}
          </div>
        </>
      ) : (
        <div
          ref={popRef}
          role="tooltip"
          style={{
            top: coords.top,
            left: coords.left,
            opacity: coords.ready ? 1 : 0,
          }}
          onMouseEnter={() => {
            if (closeTimerRef.current != null) {
              window.clearTimeout(closeTimerRef.current);
              closeTimerRef.current = null;
            }
          }}
          onMouseLeave={scheduleClose}
          onClick={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
          className="fixed z-[120] w-[264px] max-w-[calc(100vw-16px)] rounded-xl bg-surface/95 backdrop-blur-md border border-border-strong shadow-2xl p-2.5 text-left pointer-events-auto transition-opacity duration-100"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="text-[11px] font-semibold text-fg leading-tight">{entry.title}</div>
            {entry.badge && (
              <span className="shrink-0 text-[9px] font-mono uppercase tracking-wide px-1.5 py-0.5 rounded bg-surface-2 text-fg-subtle border border-border/60">
                {entry.badge}
              </span>
            )}
          </div>
          <p className="text-[11px] leading-snug text-fg-muted mt-1">{entry.what}</p>
          <div className="mt-1.5 pt-1.5 border-t border-border/70">
            <div className="text-[9px] font-semibold uppercase tracking-wider text-fg-subtle">
              How to read
            </div>
            <p className="text-[10.5px] leading-snug text-fg/90 mt-0.5">{entry.howToRead}</p>
          </div>
          {entry.signalRule && (
            <div className="mt-1.5 px-2 py-1 rounded-md bg-surface-2/80 border border-border/60 text-[10px] font-mono leading-snug text-fg-subtle">
              {entry.signalRule}
            </div>
          )}
        </div>
      ),
      document.body,
    );

  if (trigger === 'icon') {
    const visCls =
      iconVisibility === 'group-hover'
        ? open
          ? 'opacity-100 text-accent bg-accent-soft/60'
          : useSheet
            ? 'opacity-70 text-fg-subtle active:text-accent active:bg-accent-soft/60'
            : 'opacity-0 group-hover:opacity-75 focus:opacity-100 hover:!opacity-100 text-fg-subtle hover:text-accent hover:bg-accent-soft/60'
        : open
          ? 'text-accent bg-accent-soft/60'
          : 'text-fg-subtle/55 hover:text-accent hover:bg-accent-soft/60';

    return (
      <>
        <button
          ref={(el) => {
            triggerRef.current = el;
          }}
          type="button"
          aria-label={`About ${entry.title}`}
          aria-expanded={open}
          onClick={handleClick}
          onKeyDown={handleKeyDown}
          onMouseEnter={scheduleOpen}
          onMouseLeave={scheduleClose}
          onFocus={handleFocus}
          onBlur={handleBlur}
          className={`inline-flex items-center justify-center rounded transition-all shrink-0 outline-none focus-visible:ring-1 focus-visible:ring-accent/60 ${
            useSheet ? 'p-1 -m-0.5' : 'p-0.5'
          } ${visCls} ${className}`}
        >
          <Info className="w-3 h-3" />
        </button>
        {popover}
      </>
    );
  }

  return (
    <>
      <span
        ref={(el) => {
          triggerRef.current = el;
        }}
        tabIndex={0}
        role="button"
        aria-expanded={open}
        aria-label={`About ${entry.title}`}
        onClick={handleClick}
        onKeyDown={handleKeyDown}
        onMouseEnter={scheduleOpen}
        onMouseLeave={scheduleClose}
        onFocus={handleFocus}
        onBlur={handleBlur}
        className={`inline-flex items-center cursor-help border-b border-dotted transition-colors outline-none focus-visible:border-accent/70 ${
          open
            ? 'border-accent/70'
            : useSheet
              ? 'border-fg-subtle/40'
              : 'border-transparent group-hover:border-fg-subtle/40 hover:border-fg-subtle/60'
        } ${className}`}
      >
        {children}
      </span>
      {popover}
    </>
  );
}
