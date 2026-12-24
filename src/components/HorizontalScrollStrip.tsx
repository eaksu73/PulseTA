import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

interface HorizontalScrollStripProps {
  children: ReactNode;
  className?: string;
  contentClassName?: string;
  onScroll?: () => void;
  ariaLabel?: string;
}

export function HorizontalScrollStrip({
  children,
  className = '',
  contentClassName = '',
  onScroll,
  ariaLabel,
}: HorizontalScrollStripProps) {
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const [canLeft, setCanLeft] = useState(false);
  const [canRight, setCanRight] = useState(false);

  const updateScrollState = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const maxScroll = el.scrollWidth - el.clientWidth;
    if (maxScroll <= 1) {
      setCanLeft(false);
      setCanRight(false);
      return;
    }
    setCanLeft(el.scrollLeft > 1);
    setCanRight(el.scrollLeft < maxScroll - 1);
  }, []);

  useEffect(() => {
    const el = scrollerRef.current;
    const inner = contentRef.current;
    if (!el) return;

    updateScrollState();

    const ro = new ResizeObserver(() => updateScrollState());
    ro.observe(el);
    if (inner) ro.observe(inner);

    const onNativeScroll = () => {
      updateScrollState();
      onScroll?.();
    };

    const onWheel = (e: WheelEvent) => {
      if (el.scrollWidth <= el.clientWidth + 1) return;
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && e.deltaY !== 0) {
        e.preventDefault();
        el.scrollLeft += e.deltaY;
        updateScrollState();
        onScroll?.();
      }
    };

    el.addEventListener('scroll', onNativeScroll, { passive: true });
    el.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('resize', updateScrollState, { passive: true });

    return () => {
      ro.disconnect();
      el.removeEventListener('scroll', onNativeScroll);
      el.removeEventListener('wheel', onWheel);
      window.removeEventListener('resize', updateScrollState);
    };
  }, [updateScrollState, onScroll]);

  const scrollByDir = (dir: -1 | 1) => {
    const el = scrollerRef.current;
    if (!el) return;
    const amount = Math.max(140, Math.round(el.clientWidth * 0.65));
    el.scrollBy({ left: dir * amount, behavior: 'smooth' });
  };

  return (
    <div className={`relative min-w-0 flex items-center ${className}`}>
      {canLeft && (
        <button
          type="button"
          onClick={() => scrollByDir(-1)}
          aria-label="Scroll left"
          className="absolute left-0 inset-y-0 z-10 w-7 flex items-center justify-start pl-0.5 bg-gradient-to-r from-surface via-surface/90 to-transparent text-fg-muted hover:text-fg transition-colors cursor-pointer"
        >
          <ChevronLeft className="w-4 h-4 shrink-0" />
        </button>
      )}

      <div
        ref={scrollerRef}
        aria-label={ariaLabel}
        className="w-full min-w-0 overflow-x-auto no-scrollbar"
      >
        <div ref={contentRef} className={`w-max min-w-full ${contentClassName}`}>
          {children}
        </div>
      </div>

      {canRight && (
        <button
          type="button"
          onClick={() => scrollByDir(1)}
          aria-label="Scroll right"
          className="absolute right-0 inset-y-0 z-10 w-7 flex items-center justify-end pr-0.5 bg-gradient-to-l from-surface via-surface/90 to-transparent text-fg-muted hover:text-fg transition-colors cursor-pointer"
        >
          <ChevronRight className="w-4 h-4 shrink-0" />
        </button>
      )}
    </div>
  );
}
