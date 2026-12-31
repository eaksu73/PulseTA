import { useEffect, useState } from 'react';

export interface ViewportInfo {
  isCompact: boolean;
  isPhone: boolean;
  isMobile: boolean;
  isTablet: boolean;
  isDesktop: boolean;
  isWideDesktop: boolean;
  isTouch: boolean;
}

const QUERIES = {
  compact: '(max-width: 479px)',
  phone: '(max-width: 639px)',
  mobile: '(max-width: 767px)',
  tablet: '(min-width: 768px) and (max-width: 1023px)',
  desktop: '(min-width: 1024px)',
  wideDesktop: '(min-width: 1180px)',
  touch: '(hover: none), (pointer: coarse)',
} as const;

function readViewport(): ViewportInfo {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return {
      isCompact: false,
      isPhone: false,
      isMobile: false,
      isTablet: false,
      isDesktop: true,
      isWideDesktop: true,
      isTouch: false,
    };
  }
  return {
    isCompact: window.matchMedia(QUERIES.compact).matches,
    isPhone: window.matchMedia(QUERIES.phone).matches,
    isMobile: window.matchMedia(QUERIES.mobile).matches,
    isTablet: window.matchMedia(QUERIES.tablet).matches,
    isDesktop: window.matchMedia(QUERIES.desktop).matches,
    isWideDesktop: window.matchMedia(QUERIES.wideDesktop).matches,
    isTouch: window.matchMedia(QUERIES.touch).matches,
  };
}

export function useViewport(): ViewportInfo {
  const [info, setInfo] = useState<ViewportInfo>(readViewport);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;

    const lists = Object.values(QUERIES).map((q) => window.matchMedia(q));
    const onChange = () => {
      const next = readViewport();
      setInfo((prev) =>
        prev.isCompact === next.isCompact &&
        prev.isPhone === next.isPhone &&
        prev.isMobile === next.isMobile &&
        prev.isTablet === next.isTablet &&
        prev.isDesktop === next.isDesktop &&
        prev.isWideDesktop === next.isWideDesktop &&
        prev.isTouch === next.isTouch
          ? prev
          : next,
      );
    };

    onChange();
    for (const mql of lists) {
      if (typeof mql.addEventListener === 'function') {
        mql.addEventListener('change', onChange);
      } else {
        mql.addListener(onChange);
      }
    }

    return () => {
      for (const mql of lists) {
        if (typeof mql.removeEventListener === 'function') {
          mql.removeEventListener('change', onChange);
        } else {
          mql.removeListener(onChange);
        }
      }
    };
  }, []);

  return info;
}
