import type { ActiveIndicator, ChartType, DrawingObject } from './market';

export interface AuthUser {
  id: number;
  username: string;
  displayName: string;
  createdAt: number;
}

export interface SavedLayout {
  id: string;
  name: string;
  createdAt: number;
  chartType: ChartType;
  priceScaleMode: 'linear' | 'log';
  indicators: ActiveIndicator[];
  showEvents: boolean;
}

export type PriceAlertKind = 'price-above' | 'price-below' | 'rsi-above' | 'rsi-below';

export interface PriceAlert {
  id: string;
  symbol: string;
  kind: PriceAlertKind;
  threshold: number;
  note?: string;
  active: boolean;
  triggeredAt?: number | null;
  createdAt: number;
}

export interface WorkspaceSnapshot {
  version: 1;
  symbol?: string;
  range?: string;
  interval?: string;
  chartType?: ChartType;
  priceScaleMode?: 'linear' | 'log';
  theme?: 'dark' | 'light';
  indicators?: ActiveIndicator[];
  indicatorsHidden?: boolean;
  watchlist?: string[];
  recentSearches?: string[];
  drawingsBySymbol?: Record<string, DrawingObject[]>;
  showEvents?: boolean;
  compareSymbol?: string | null;
  compareNormalized?: boolean;
  drawerOpen?: boolean;
  drawerWidth?: number;
  drawerTextSize?: 'compact' | 'comfortable' | 'large';
  savedLayouts?: SavedLayout[];
  alertsBySymbol?: Record<string, PriceAlert[]>;
}
