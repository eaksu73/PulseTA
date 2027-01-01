import type { ActiveIndicator, ChartType, DrawingObject } from '../types/market';

export interface SharedWorkspaceState {
  symbol: string;
  range: string;
  interval: string;
  chartType: ChartType;
  priceScaleMode: 'linear' | 'log';
  compareSymbol: string | null;
  compareNormalized: boolean;
  showEvents: boolean;
  indicators: ActiveIndicator[];
  drawings?: DrawingObject[];
}

const VALID_CHART_TYPES = new Set<ChartType>([
  'candlestick',
  'hollow',
  'heikin-ashi',
  'bar',
  'line',
  'area',
  'baseline',
]);

const VALID_RANGES = new Set([
  '1d',
  '5d',
  '1mo',
  '3mo',
  '6mo',
  'ytd',
  '1y',
  '2y',
  '5y',
  '10y',
  'max',
]);

const VALID_INTERVALS = new Set(['1m', '2m', '5m', '15m', '30m', '60m', '90m', '1h', '1d', '1wk', '1mo']);

const SYMBOL_RE = /^[A-Z0-9^.=_-]{1,20}$/;

function toBase64Url(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(b64url: string): string {
  let b64 = b64url.replace(/-/g, '+').replace(/_/g, '/');
  while (b64.length % 4) b64 += '=';
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

export function encodeWorkspaceShareHash(state: SharedWorkspaceState): string {
  const compactDrawings = Array.isArray(state.drawings) ? state.drawings.slice(-25) : undefined;
  const payload = {
    v: 1,
    s: state.symbol,
    r: state.range,
    iv: state.interval,
    ct: state.chartType,
    ps: state.priceScaleMode,
    cmp: state.compareSymbol || null,
    cn: state.compareNormalized,
    ev: state.showEvents,
    ind: state.indicators.slice(0, 20),
    dr: compactDrawings && compactDrawings.length > 0 ? compactDrawings : undefined,
  };
  return `#ws=${toBase64Url(JSON.stringify(payload))}`;
}

export function decodeWorkspaceShareHash(hash: string): SharedWorkspaceState | null {
  if (!hash || typeof hash !== 'string') return null;
  const cleaned = hash.startsWith('#') ? hash.slice(1) : hash;
  const match = /(?:^|&)ws=([A-Za-z0-9\-_]+)/.exec(cleaned);
  if (!match) return null;

  try {
    const raw = JSON.parse(fromBase64Url(match[1]));
    if (!raw || typeof raw !== 'object' || raw.v !== 1) return null;

    const symbol = typeof raw.s === 'string' ? raw.s.trim().toUpperCase() : '';
    if (!SYMBOL_RE.test(symbol)) return null;

    const range = typeof raw.r === 'string' && VALID_RANGES.has(raw.r) ? raw.r : '1y';
    const interval = typeof raw.iv === 'string' && VALID_INTERVALS.has(raw.iv) ? raw.iv : '1d';
    const chartType: ChartType =
      typeof raw.ct === 'string' && VALID_CHART_TYPES.has(raw.ct as ChartType)
        ? (raw.ct as ChartType)
        : 'candlestick';
    const priceScaleMode: 'linear' | 'log' = raw.ps === 'log' ? 'log' : 'linear';
    const compareSymbol =
      typeof raw.cmp === 'string' && SYMBOL_RE.test(raw.cmp.trim().toUpperCase())
        ? raw.cmp.trim().toUpperCase()
        : null;
    const compareNormalized = raw.cn !== false;
    const showEvents = raw.ev !== false;

    const indicators: ActiveIndicator[] = Array.isArray(raw.ind)
      ? raw.ind
          .filter(
            (a: unknown): a is ActiveIndicator =>
              Boolean(a) &&
              typeof a === 'object' &&
              typeof (a as ActiveIndicator).id === 'string' &&
              typeof (a as ActiveIndicator).uid === 'string' &&
              typeof (a as ActiveIndicator).color === 'string' &&
              typeof (a as ActiveIndicator).params === 'object',
          )
          .slice(0, 20)
          .map((a: ActiveIndicator) => ({
            uid: a.uid,
            id: a.id,
            params: a.params,
            color: a.color,
            visible: a.visible !== false,
            ...(typeof a.paneHeight === 'number' ? { paneHeight: a.paneHeight } : {}),
          }))
      : [];

    const drawings: DrawingObject[] | undefined = Array.isArray(raw.dr)
      ? raw.dr
          .filter(
            (d: unknown): d is DrawingObject =>
              Boolean(d) &&
              typeof d === 'object' &&
              typeof (d as DrawingObject).id === 'string' &&
              typeof (d as DrawingObject).tool === 'string' &&
              Array.isArray((d as DrawingObject).points) &&
              (d as DrawingObject).points.every(
                (p) =>
                  Boolean(p) &&
                  typeof p.time === 'number' &&
                  Number.isFinite(p.time) &&
                  typeof p.price === 'number' &&
                  Number.isFinite(p.price),
              ),
          )
          .slice(-25)
      : undefined;

    return {
      symbol,
      range,
      interval,
      chartType,
      priceScaleMode,
      compareSymbol,
      compareNormalized,
      showEvents,
      indicators,
      ...(drawings && drawings.length > 0 ? { drawings } : {}),
    };
  } catch {
    return null;
  }
}
