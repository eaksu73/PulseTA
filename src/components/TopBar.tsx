import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Activity,
  Bell,
  Check,
  Clock,
  Copy,
  ExternalLink,
  KeyRound,
  LogIn,
  LogOut,
  Moon,
  PanelRight,
  RefreshCw,
  Save,
  Search,
  Star,
  Sun,
  TrendingUp,
  User,
  X,
} from 'lucide-react';
import type { QuoteMeta, SearchResult } from '../types/market';
import type { AuthUser } from '../types/workspace';
import { fetchTrendingSymbols, searchSymbols } from '../services/marketApi';
import { currencySymbol, formatPercent, formatPrice, formatSignedPrice, formatVolume } from '../utils/format';

interface TopBarProps {
  quote: QuoteMeta | null;
  symbol: string;
  loading: boolean;
  theme: 'dark' | 'light';
  drawerOpen: boolean;
  isWatched: boolean;
  isMobile?: boolean;
  isTouch?: boolean;
  sourceLabel?: string;
  isSampleSource?: boolean;
  loadingHistory?: boolean;
  recentSearches?: string[];
  onRecentSearchesChange?: (next: string[]) => void;
  alertCount?: number;
  triggeredAlertCount?: number;
  onToggleAlerts?: (anchor: DOMRect | null) => void;
  authAvailable?: boolean;
  authUser?: AuthUser | null;
  syncStatus?: 'idle' | 'saving' | 'saved' | 'error';
  onOpenAuth?: () => void;
  onLogout?: () => void;
  onSaveWorkspaceNow?: () => void;
  onChangePassword?: (currentPassword: string, newPassword: string) => Promise<void>;
  onSelectSymbol: (symbol: string) => void;
  onToggleTheme: () => void;
  onToggleDrawer: () => void;
  onToggleWatch: () => void;
  onRefresh: () => void;
}

const FALLBACK_TICKERS = ['AAPL', 'MSFT', 'NVDA', 'TSLA', 'SPY', 'BTC-USD', 'EURUSD=X'];
const RECENT_STORAGE_KEY = 'pulseta:recentSearches';
const MAX_RECENT_SEARCHES = 8;

function readRecentSearches(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const item of parsed) {
      const sym = String(item || '')
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9.\-^=]/g, '')
        .slice(0, 20);
      if (!sym || seen.has(sym)) continue;
      seen.add(sym);
      out.push(sym);
      if (out.length >= MAX_RECENT_SEARCHES) break;
    }
    return out;
  } catch {
    return [];
  }
}

function writeRecentSearches(list: string[]): void {
  try {
    localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(list));
  } catch {
    // ignore storage errors in restricted file:// or private browsing contexts
  }
}

const BUILD_INFO: BuildInfo =
  typeof __BUILD_INFO__ !== 'undefined'
    ? __BUILD_INFO__
    : { version: '1.5.1', commit: 'dev', builtAt: new Date().toISOString(), mode: 'web' };

function formatBuildTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())} UTC`;
}

export function TopBar({
  quote,
  symbol,
  loading,
  theme,
  drawerOpen,
  isWatched,
  isMobile = false,
  isTouch = false,
  sourceLabel,
  isSampleSource = false,
  loadingHistory = false,
  recentSearches: controlledRecent,
  onRecentSearchesChange,
  alertCount = 0,
  triggeredAlertCount = 0,
  onToggleAlerts,
  authAvailable = false,
  authUser = null,
  syncStatus = 'idle',
  onOpenAuth,
  onLogout,
  onSaveWorkspaceNow,
  onChangePassword,
  onSelectSymbol,
  onToggleTheme,
  onToggleDrawer,
  onToggleWatch,
  onRefresh,
}: TopBarProps) {
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [internalRecent, setInternalRecent] = useState<string[]>(readRecentSearches);
  const recentSearches = controlledRecent ?? internalRecent;
  const [trendingSymbols, setTrendingSymbols] = useState<string[]>([]);
  const [loadingTrending, setLoadingTrending] = useState(false);
  const [buildInfoOpen, setBuildInfoOpen] = useState(false);
  const [buildInfoPos, setBuildInfoPos] = useState<{ top: number; left: number }>({ top: 56, left: 12 });
  const [copiedBuildInfo, setCopiedBuildInfo] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [accountPos, setAccountPos] = useState<{ top: number; right: number }>({ top: 56, right: 12 });
  const [pwOpen, setPwOpen] = useState(false);
  const [curPw, setCurPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [pwMsg, setPwMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pwBusy, setPwBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const brandBtnRef = useRef<HTMLButtonElement | null>(null);
  const buildInfoRef = useRef<HTMLDivElement | null>(null);
  const accountBtnRef = useRef<HTMLButtonElement | null>(null);
  const accountMenuRef = useRef<HTMLDivElement | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const trendingFetchedRef = useRef(false);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current != null) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  // Keyboard shortcut: / or Cmd/Ctrl+K
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput = target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA' || target?.tagName === 'SELECT';
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen(true);
        setTimeout(() => inputRef.current?.focus(), 0);
      } else if (e.key === '/' && !isInput) {
        e.preventDefault();
        setSearchOpen(true);
        setTimeout(() => inputRef.current?.focus(), 0);
      } else if (e.key === 'Escape' && accountOpen) {
        setAccountOpen(false);
      } else if (e.key === 'Escape' && buildInfoOpen) {
        setBuildInfoOpen(false);
      } else if (e.key === 'Escape' && searchOpen) {
        setSearchOpen(false);
        setQuery('');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [searchOpen, buildInfoOpen, accountOpen]);

  // Close dropdown on outside click (pointerdown supports touch & mouse)
  useEffect(() => {
    if (isMobile) return;
    const onDocClick = (e: PointerEvent) => {
      const target = e.target as Node;
      if (wrapperRef.current && !wrapperRef.current.contains(target)) {
        setSearchOpen(false);
      }
      if (
        buildInfoOpen &&
        !brandBtnRef.current?.contains(target) &&
        !buildInfoRef.current?.contains(target)
      ) {
        setBuildInfoOpen(false);
      }
      if (
        accountOpen &&
        !accountBtnRef.current?.contains(target) &&
        !accountMenuRef.current?.contains(target)
      ) {
        setAccountOpen(false);
      }
    };
    const onResize = () => {
      if (buildInfoOpen && brandBtnRef.current) {
        const r = brandBtnRef.current.getBoundingClientRect();
        setBuildInfoPos({
          top: r.bottom + 6,
          left: Math.max(8, Math.min(r.left, window.innerWidth - 272)),
        });
      }
      if (accountOpen && accountBtnRef.current) {
        const r = accountBtnRef.current.getBoundingClientRect();
        setAccountPos({
          top: r.bottom + 6,
          right: Math.max(8, window.innerWidth - r.right),
        });
      }
    };
    document.addEventListener('pointerdown', onDocClick);
    window.addEventListener('resize', onResize);
    return () => {
      document.removeEventListener('pointerdown', onDocClick);
      window.removeEventListener('resize', onResize);
    };
  }, [isMobile, buildInfoOpen, accountOpen]);

  // Debounced symbol search
  useEffect(() => {
    if (!searchOpen) return;
    if (!query.trim()) {
      setResults([]);
      return;
    }
    const timer = window.setTimeout(async () => {
      setSearching(true);
      try {
        const res = await searchSymbols(query);
        setResults(res);
      } finally {
        setSearching(false);
      }
    }, 180);
    return () => window.clearTimeout(timer);
  }, [query, searchOpen]);

  // Lazy-fetch live Yahoo trending tickers the first time search opens
  useEffect(() => {
    if (!searchOpen || trendingFetchedRef.current) return;
    let cancelled = false;
    setLoadingTrending(true);
    fetchTrendingSymbols()
      .then((list) => {
        if (cancelled) return;
        if (list.length > 0) {
          trendingFetchedRef.current = true;
          setTrendingSymbols(list);
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingTrending(false);
      });
    return () => {
      cancelled = true;
    };
  }, [searchOpen]);

  const updateRecent = (next: string[]) => {
    if (onRecentSearchesChange) {
      onRecentSearchesChange(next);
    } else {
      setInternalRecent(next);
      writeRecentSearches(next);
    }
  };

  const handlePick = (sym: string) => {
    const clean = sym.trim().toUpperCase();
    if (!clean) return;
    updateRecent([clean, ...recentSearches.filter((s) => s !== clean)].slice(0, MAX_RECENT_SEARCHES));
    setSearchOpen(false);
    setQuery('');
    onSelectSymbol(clean);
  };

  const handleRemoveRecent = (sym: string) => {
    updateRecent(recentSearches.filter((s) => s !== sym));
  };

  const handleClearRecent = () => {
    updateRecent([]);
  };

  const renderEmptySearchPanel = (mobileLayout: boolean) => {
    const hasRecent = recentSearches.length > 0;
    const showOfflineFallback =
      !loadingTrending && trendingSymbols.length === 0 && !hasRecent;
    const popularList = trendingSymbols.length > 0 ? trendingSymbols : showOfflineFallback ? FALLBACK_TICKERS : [];
    const showPopularSection = loadingTrending || popularList.length > 0;

    return (
      <div className={mobileLayout ? 'space-y-4' : 'p-2 space-y-3'}>
        {hasRecent && (
          <div>
            <div className="flex items-center justify-between gap-2 mb-2 px-0.5">
              <div
                className={`flex items-center gap-1.5 font-semibold uppercase tracking-wider text-fg-subtle ${
                  mobileLayout ? 'text-[11px]' : 'text-[10px]'
                }`}
              >
                <Clock className={mobileLayout ? 'w-3.5 h-3.5' : 'w-3 h-3'} />
                <span>Recent</span>
              </div>
              <button
                type="button"
                onClick={handleClearRecent}
                className={`font-medium text-fg-subtle hover:text-fg transition-colors ${
                  mobileLayout ? 'text-xs px-1.5 py-0.5' : 'text-[10px]'
                }`}
              >
                Clear
              </button>
            </div>
            <div className={`flex flex-wrap ${mobileLayout ? 'gap-2' : 'gap-1.5'}`}>
              {recentSearches.map((t) => (
                <div
                  key={t}
                  className={`inline-flex items-center rounded-lg bg-surface-2 hover:bg-surface-hover border border-border transition-colors overflow-hidden ${
                    mobileLayout ? 'h-9' : 'h-7'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => handlePick(t)}
                    className={`h-full font-mono font-semibold text-fg hover:text-accent transition-colors ${
                      mobileLayout ? 'pl-3 pr-1.5 text-xs' : 'pl-2.5 pr-1 text-[11px]'
                    }`}
                  >
                    {t}
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleRemoveRecent(t);
                    }}
                    aria-label={`Remove ${t} from recent searches`}
                    title={`Remove ${t}`}
                    className={`h-full flex items-center justify-center text-fg-subtle hover:text-bear hover:bg-bear/10 transition-colors ${
                      mobileLayout ? 'w-7' : 'w-6'
                    }`}
                  >
                    <X className={mobileLayout ? 'w-3.5 h-3.5' : 'w-3 h-3'} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {showPopularSection && (
          <div className={hasRecent ? 'pt-3 border-t border-border' : ''}>
            <div
              className={`flex items-center gap-1.5 font-semibold uppercase tracking-wider text-fg-subtle mb-2 px-0.5 ${
                mobileLayout ? 'text-[11px]' : 'text-[10px]'
              }`}
            >
              <TrendingUp className={mobileLayout ? 'w-3.5 h-3.5' : 'w-3 h-3'} />
              <span>{trendingSymbols.length > 0 ? 'Popular · Yahoo Finance' : 'Popular'}</span>
            </div>

            {loadingTrending && trendingSymbols.length === 0 ? (
              <div className={`flex flex-wrap ${mobileLayout ? 'gap-2' : 'gap-1.5'}`}>
                {Array.from({ length: 6 }).map((_, i) => (
                  <div
                    key={i}
                    className={`rounded-lg bg-surface-2 animate-pulse ${
                      mobileLayout ? 'h-9 w-16' : 'h-7 w-14'
                    }`}
                  />
                ))}
              </div>
            ) : (
              <div className={`flex flex-wrap ${mobileLayout ? 'gap-2' : 'gap-1.5'}`}>
                {popularList.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => handlePick(t)}
                    className={`rounded-lg bg-surface-2 hover:bg-accent-soft hover:text-accent border border-border font-mono font-medium text-fg transition-colors ${
                      mobileLayout ? 'h-9 px-3.5 text-xs' : 'h-7 px-2.5 text-[11px]'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  const isUp = (quote?.change ?? 0) >= 0;
  const curr = currencySymbol(quote?.currency || 'USD');
  const priceHint = quote?.priceHint ?? 2;

  const isSingleFile = BUILD_INFO.mode === 'single-file';
  const builtLabel = formatBuildTime(BUILD_INFO.builtAt);
  const pageHost =
    typeof window === 'undefined'
      ? '—'
      : window.location.protocol === 'file:'
        ? 'Local File'
        : window.location.host || 'Local File';

  const toggleBuildInfo = () => {
    setSearchOpen(false);
    setBuildInfoOpen((prev) => {
      const next = !prev;
      if (next && !isMobile && brandBtnRef.current) {
        const r = brandBtnRef.current.getBoundingClientRect();
        setBuildInfoPos({
          top: r.bottom + 6,
          left: Math.max(8, Math.min(r.left, window.innerWidth - 272)),
        });
      }
      return next;
    });
  };

  const handleCopyBuildInfo = async () => {
    const text = `PulseTA v${BUILD_INFO.version} (${BUILD_INFO.commit}) · ${BUILD_INFO.mode} · built ${BUILD_INFO.builtAt}`;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); } catch { /* ignore */ }
      document.body.removeChild(ta);
    }
    setCopiedBuildInfo(true);
    if (copyTimerRef.current != null) window.clearTimeout(copyTimerRef.current);
    copyTimerRef.current = window.setTimeout(() => setCopiedBuildInfo(false), 1800);
  };

  const buildInfoBody = (
    <>
      <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-border">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-accent/15 border border-accent/30 flex items-center justify-center text-accent shrink-0">
            <Activity className="w-4 h-4 stroke-[2.2]" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-semibold text-fg leading-tight">
              PulseTA <span className="font-mono text-fg-muted">v{BUILD_INFO.version}</span>
            </div>
            <div className="mt-1 inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-medium uppercase tracking-wide bg-accent-soft text-accent border border-accent/25">
              {isSingleFile ? 'Standalone HTML' : 'Web Server'}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setBuildInfoOpen(false)}
          aria-label="Close build info"
          className="p-1 rounded-lg text-fg-subtle hover:text-fg hover:bg-surface-hover shrink-0"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <dl className="mt-2.5 space-y-1.5 text-[11px]">
        <div className="flex items-center justify-between gap-2">
          <dt className="text-fg-subtle">Version</dt>
          <dd className="font-mono text-fg tabular-nums">v{BUILD_INFO.version}</dd>
        </div>
        <div className="flex items-center justify-between gap-2">
          <dt className="text-fg-subtle">Commit</dt>
          <dd className="font-mono text-fg tabular-nums">{BUILD_INFO.commit}</dd>
        </div>
        <div className="flex items-center justify-between gap-2">
          <dt className="text-fg-subtle">Built</dt>
          <dd className="font-mono text-fg tabular-nums">{builtLabel}</dd>
        </div>
        <div className="flex items-center justify-between gap-2">
          <dt className="text-fg-subtle">Bundle</dt>
          <dd className="font-mono text-fg">{isSingleFile ? 'Single-file HTML' : 'Standard Web'}</dd>
        </div>
        <div className="flex items-center justify-between gap-2">
          <dt className="text-fg-subtle">Page</dt>
          <dd className="font-mono text-fg truncate max-w-[160px]" title={pageHost}>{pageHost}</dd>
        </div>
      </dl>

      <div className="mt-3 pt-2.5 border-t border-border flex items-center gap-2">
        <button
          type="button"
          onClick={handleCopyBuildInfo}
          className="flex-1 h-8 md:h-7 px-2.5 rounded-lg bg-surface-2 hover:bg-surface-hover border border-border text-[11px] font-medium text-fg flex items-center justify-center gap-1.5 transition-colors"
        >
          {copiedBuildInfo ? (
            <>
              <Check className="w-3.5 h-3.5 text-bull" />
              <span className="text-bull">Copied</span>
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5 text-fg-muted" />
              <span>Copy build info</span>
            </>
          )}
        </button>
        <a
          href="https://github.com/eaksu73/PulseTA"
          target="_blank"
          rel="noopener noreferrer"
          className="h-8 md:h-7 px-2.5 rounded-lg bg-surface-2 hover:bg-surface-hover border border-border text-[11px] font-medium text-fg-muted hover:text-fg flex items-center gap-1 transition-colors shrink-0"
          title="Open GitHub repository"
        >
          <span>GitHub</span>
          <ExternalLink className="w-3 h-3" />
        </a>
      </div>
    </>
  );

  const buildInfoPopover =
    buildInfoOpen &&
    createPortal(
      isMobile ? (
        <>
          <div
            className="fixed inset-0 z-[120] bg-black/45 backdrop-blur-[1px]"
            onClick={() => setBuildInfoOpen(false)}
          />
          <div
            ref={buildInfoRef}
            role="dialog"
            aria-modal="true"
            aria-label="PulseTA version and build information"
            className="fixed inset-x-0 bottom-0 z-[121] rounded-t-2xl bg-surface border-t border-border-strong shadow-2xl p-4 pb-safe"
          >
            <div className="w-10 h-1 rounded-full bg-border-strong mx-auto mb-3" />
            {buildInfoBody}
          </div>
        </>
      ) : (
        <div
          ref={buildInfoRef}
          role="dialog"
          aria-label="PulseTA version and build information"
          style={{ top: buildInfoPos.top, left: buildInfoPos.left }}
          className="fixed z-[115] w-[264px] rounded-xl bg-surface border border-border-strong shadow-2xl p-3"
        >
          {buildInfoBody}
        </div>
      ),
      document.body,
    );

  const toggleAccountMenu = () => {
    if (!accountOpen && accountBtnRef.current) {
      const r = accountBtnRef.current.getBoundingClientRect();
      setAccountPos({
        top: r.bottom + 6,
        right: Math.max(8, window.innerWidth - r.right),
      });
    }
    setPwMsg(null);
    setAccountOpen((v) => !v);
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onChangePassword) return;
    setPwMsg(null);
    if (newPw.length < 6) {
      setPwMsg({ ok: false, text: 'New password must be at least 6 characters.' });
      return;
    }
    setPwBusy(true);
    try {
      await onChangePassword(curPw, newPw);
      setCurPw('');
      setNewPw('');
      setPwMsg({ ok: true, text: 'Password updated.' });
    } catch (err) {
      setPwMsg({ ok: false, text: err instanceof Error ? err.message : 'Failed to update password.' });
    } finally {
      setPwBusy(false);
    }
  };

  const syncLabel =
    syncStatus === 'saving'
      ? 'Saving…'
      : syncStatus === 'saved'
        ? 'Synced'
        : syncStatus === 'error'
          ? 'Sync error'
          : 'Ready';

  const accountPopoverBody = authUser && (
    <div className="space-y-2.5">
      <div className="flex items-start justify-between gap-2 pb-2 border-b border-border">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-8 h-8 rounded-full bg-accent/15 border border-accent/30 flex items-center justify-center text-accent font-semibold text-xs shrink-0 uppercase">
            {(authUser.displayName || authUser.username).slice(0, 1)}
          </div>
          <div className="min-w-0">
            <div className="text-xs font-semibold text-fg truncate">{authUser.displayName}</div>
            <div className="text-[10px] font-mono text-fg-subtle truncate">@{authUser.username}</div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setAccountOpen(false)}
          aria-label="Close account menu"
          className="p-1 rounded-lg text-fg-subtle hover:text-fg hover:bg-surface-hover"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="flex items-center justify-between text-[11px]">
        <span className="text-fg-subtle">Workspace sync</span>
        <span
          className={`font-medium ${
            syncStatus === 'error'
              ? 'text-bear'
              : syncStatus === 'saving'
                ? 'text-warn'
                : 'text-bull'
          }`}
        >
          {syncLabel}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-1.5">
        <button
          type="button"
          onClick={() => onSaveWorkspaceNow?.()}
          className="h-8 px-2 rounded-lg bg-surface-2 hover:bg-surface-hover border border-border text-[11px] font-medium text-fg flex items-center justify-center gap-1.5 transition-colors"
        >
          <Save className="w-3 h-3 text-accent" />
          Save now
        </button>
        <button
          type="button"
          onClick={() => {
            setPwOpen((v) => !v);
            setPwMsg(null);
          }}
          className="h-8 px-2 rounded-lg bg-surface-2 hover:bg-surface-hover border border-border text-[11px] font-medium text-fg flex items-center justify-center gap-1.5 transition-colors"
        >
          <KeyRound className="w-3 h-3 text-fg-muted" />
          Password
        </button>
      </div>

      {pwOpen && (
        <form onSubmit={handlePasswordSubmit} className="space-y-1.5 pt-2 border-t border-border">
          <input
            type="password"
            value={curPw}
            onChange={(e) => setCurPw(e.target.value)}
            placeholder="Current password"
            className="w-full h-8 px-2.5 rounded-lg bg-surface-2 border border-border text-base sm:text-xs text-fg outline-none focus:border-accent"
          />
          <input
            type="password"
            value={newPw}
            onChange={(e) => setNewPw(e.target.value)}
            placeholder="New password (min 6)"
            className="w-full h-8 px-2.5 rounded-lg bg-surface-2 border border-border text-base sm:text-xs text-fg outline-none focus:border-accent"
          />
          {pwMsg && (
            <div className={`text-[10px] ${pwMsg.ok ? 'text-bull' : 'text-bear'}`}>{pwMsg.text}</div>
          )}
          <button
            type="submit"
            disabled={pwBusy}
            className="w-full h-8 rounded-lg bg-accent hover:bg-accent/90 text-white text-[11px] font-medium disabled:opacity-60"
          >
            {pwBusy ? 'Updating…' : 'Update password'}
          </button>
        </form>
      )}

      <button
        type="button"
        onClick={() => {
          setAccountOpen(false);
          onLogout?.();
        }}
        className="w-full h-8 px-2.5 rounded-lg border border-border hover:border-bear/40 hover:bg-bear/10 text-[11px] font-medium text-fg-muted hover:text-bear flex items-center justify-center gap-1.5 transition-colors"
      >
        <LogOut className="w-3.5 h-3.5" />
        Sign Out
      </button>
    </div>
  );

  const accountPopover =
    accountOpen &&
    authUser &&
    createPortal(
      isMobile ? (
        <>
          <div
            className="fixed inset-0 z-[122] bg-black/45 backdrop-blur-[1px]"
            onClick={() => setAccountOpen(false)}
          />
          <div
            ref={accountMenuRef}
            role="dialog"
            aria-modal="true"
            aria-label="Account menu"
            className="fixed inset-x-0 bottom-0 z-[123] rounded-t-2xl bg-surface border-t border-border-strong shadow-2xl p-4 pb-safe"
          >
            <div className="w-10 h-1 rounded-full bg-border-strong mx-auto mb-3" />
            {accountPopoverBody}
          </div>
        </>
      ) : (
        <div
          ref={accountMenuRef}
          role="dialog"
          aria-label="Account menu"
          style={{ top: accountPos.top, right: accountPos.right }}
          className="fixed z-[116] w-[260px] rounded-xl bg-surface border border-border-strong shadow-2xl p-3"
        >
          {accountPopoverBody}
        </div>
      ),
      document.body,
    );

  const mobileSearchOverlay =
    searchOpen &&
    isMobile &&
    createPortal(
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Search tickers"
        className="fixed inset-0 z-[110] bg-bg flex flex-col pt-safe pb-safe"
      >
        <div className="flex items-center gap-2 px-3 py-2.5 border-b border-border bg-surface shrink-0">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handlePick(results[0]?.symbol || query);
            }}
            className="flex-1 flex items-center gap-2 h-10 px-3 rounded-xl bg-surface-2 border border-border focus-within:border-accent"
          >
            <Search className="w-4 h-4 text-accent shrink-0" />
            <input
              ref={inputRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search ticker or company…"
              className="flex-1 min-w-0 bg-transparent text-base text-fg placeholder:text-fg-subtle outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="p-1 text-fg-subtle hover:text-fg"
                aria-label="Clear search"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </form>
          <button
            type="button"
            onClick={() => {
              setSearchOpen(false);
              setQuery('');
            }}
            className="h-10 px-3 rounded-xl text-sm font-medium text-accent hover:bg-surface-hover shrink-0"
          >
            Cancel
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-1">
          {!query.trim() ? (
            renderEmptySearchPanel(true)
          ) : searching ? (
            <div className="px-3 py-10 text-center text-sm text-fg-subtle">Searching open market symbols…</div>
          ) : results.length === 0 ? (
            <button
              type="button"
              onClick={() => handlePick(query)}
              className="w-full min-h-[48px] px-3 py-3 rounded-xl bg-surface-2 border border-border text-center text-sm text-fg-muted"
            >
              Load symbol <span className="font-mono font-semibold text-fg">{query.toUpperCase()}</span>
            </button>
          ) : (
            results.map((r) => (
              <button
                key={`${r.symbol}-${r.exchange}`}
                type="button"
                onClick={() => handlePick(r.symbol)}
                className="w-full min-h-[48px] flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl bg-surface/60 hover:bg-surface-hover border border-border/60 text-left transition-colors"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-semibold text-sm text-fg">{r.symbol}</span>
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-surface-2 text-fg-subtle">
                      {r.type}
                    </span>
                  </div>
                  <div className="text-xs text-fg-muted truncate mt-0.5">{r.name}</div>
                </div>
                <span className="text-[11px] text-fg-subtle shrink-0">{r.exchange}</span>
              </button>
            ))
          )}
        </div>
      </div>,
      document.body,
    );

  if (isMobile) {
    return (
      <>
        <header className="pt-safe shrink-0 bg-surface border-b border-border z-30">
          {/* Row 1: Brand + Search + Star + Refresh + Theme */}
          <div className="h-[44px] px-2.5 flex items-center gap-1.5">
            <button
              ref={brandBtnRef}
              type="button"
              onClick={toggleBuildInfo}
              aria-expanded={buildInfoOpen}
              aria-label={`PulseTA v${BUILD_INFO.version} build info`}
              title={`PulseTA v${BUILD_INFO.version} · ${BUILD_INFO.commit}`}
              className="flex flex-col items-center justify-center shrink-0 select-none rounded-lg px-1 py-0.5 hover:bg-surface-hover transition-colors"
            >
              <div className="w-6 h-6 rounded-md bg-accent/15 border border-accent/30 flex items-center justify-center text-accent">
                <Activity className="w-3.5 h-3.5 stroke-[2.2]" />
              </div>
              <span className="text-[8px] font-mono text-fg-subtle leading-none mt-0.5 tabular-nums">
                v{BUILD_INFO.version}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setSearchOpen(true);
                setTimeout(() => inputRef.current?.focus(), 0);
              }}
              className="flex-1 min-w-0 h-9 px-2.5 rounded-lg bg-surface-2 hover:bg-surface-hover border border-border flex items-center gap-2 text-left transition-colors"
            >
              <Search className="w-3.5 h-3.5 text-fg-subtle shrink-0" />
              <span className="font-mono font-semibold text-sm text-fg tracking-wide shrink-0">{symbol}</span>
              {quote?.shortName && (
                <span className="text-xs text-fg-subtle truncate">{quote.shortName}</span>
              )}
            </button>

            <button
              type="button"
              onClick={onToggleWatch}
              className={`h-9 w-9 rounded-lg border flex items-center justify-center transition-colors shrink-0 ${
                isWatched
                  ? 'border-warn/40 bg-warn/10 text-warn'
                  : 'border-transparent hover:bg-surface-hover text-fg-subtle hover:text-fg'
              }`}
              title={isWatched ? 'Remove from watchlist' : 'Add to watchlist'}
              aria-label={isWatched ? 'Remove from watchlist' : 'Add to watchlist'}
            >
              <Star className={`w-4 h-4 ${isWatched ? 'fill-current' : ''}`} />
            </button>

            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              className="h-9 w-9 rounded-lg flex items-center justify-center hover:bg-surface-hover text-fg-muted hover:text-fg transition-colors disabled:opacity-50 shrink-0"
              title="Refresh live quote"
              aria-label="Refresh live quote"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-accent' : ''}`} />
            </button>

            {onToggleAlerts && (
              <button
                type="button"
                onClick={(e) => onToggleAlerts(e.currentTarget.getBoundingClientRect())}
                className="relative h-9 w-9 rounded-lg flex items-center justify-center hover:bg-surface-hover text-fg-muted hover:text-fg transition-colors shrink-0"
                title="Price & RSI alerts"
                aria-label="Price and RSI alerts"
              >
                <Bell className="w-4 h-4" />
                {(triggeredAlertCount > 0 || alertCount > 0) && (
                  <span
                    className={`absolute top-1.5 right-1.5 w-2 h-2 rounded-full ${
                      triggeredAlertCount > 0 ? 'bg-warn animate-pulse' : 'bg-accent'
                    }`}
                  />
                )}
              </button>
            )}

            {authAvailable && (
              authUser ? (
                <button
                  ref={accountBtnRef}
                  type="button"
                  onClick={toggleAccountMenu}
                  className="h-9 w-9 rounded-lg bg-accent-soft border border-accent/30 text-accent font-semibold text-xs flex items-center justify-center shrink-0 uppercase"
                  title={`Signed in as ${authUser.displayName}`}
                  aria-label="Account menu"
                >
                  {(authUser.displayName || authUser.username).slice(0, 1)}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onOpenAuth?.()}
                  className="h-9 w-9 rounded-lg flex items-center justify-center hover:bg-surface-hover text-fg-muted hover:text-fg transition-colors shrink-0"
                  title="Sign in to sync workspace"
                  aria-label="Sign in"
                >
                  <User className="w-4 h-4" />
                </button>
              )
            )}

            <button
              type="button"
              onClick={onToggleTheme}
              className="h-9 w-9 rounded-lg flex items-center justify-center hover:bg-surface-hover text-fg-muted hover:text-fg transition-colors shrink-0"
              title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>

          {/* Row 2: Live Quote + Market State / Source */}
          <div className="h-[34px] px-2.5 pb-1 flex items-center justify-between gap-2 min-w-0">
            {quote ? (
              <div className="flex items-baseline gap-1.5 min-w-0 truncate">
                <span className="font-mono font-bold text-[15px] tabular-nums tracking-tight text-fg shrink-0">
                  {curr}
                  {formatPrice(quote.price, priceHint)}
                </span>
                <span
                  className={`font-mono text-[11px] font-medium tabular-nums truncate ${
                    isUp ? 'text-bull' : 'text-bear'
                  }`}
                >
                  {formatSignedPrice(quote.change, priceHint)} ({formatPercent(quote.changePercent)})
                </span>
              </div>
            ) : (
              <div className="h-4 w-32 rounded bg-surface-2 animate-pulse" />
            )}

            <div className="flex items-center gap-1.5 text-[10px] text-fg-subtle shrink-0">
              {loadingHistory ? (
                <span className="flex items-center gap-1 text-accent">
                  <RefreshCw className="w-2.5 h-2.5 animate-spin" />
                  <span>History…</span>
                </span>
              ) : (
                <span className="flex items-center gap-1">
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      isSampleSource
                        ? 'bg-warn'
                        : quote?.marketState === 'OPEN'
                          ? 'bg-bull animate-pulse'
                          : quote?.marketState === 'PRE' || quote?.marketState === 'POST'
                            ? 'bg-warn'
                            : 'bg-fg-subtle'
                    }`}
                  />
                  <span className="truncate max-w-[115px]">
                    {sourceLabel
                      ? sourceLabel
                      : quote
                        ? `${quote.exchangeCode || quote.exchange} · ${quote.marketState}`
                        : 'Connecting…'}
                  </span>
                </span>
              )}
            </div>
          </div>
        </header>
        {mobileSearchOverlay}
        {buildInfoPopover}
        {accountPopover}
      </>
    );
  }

  return (
    <header className="h-[52px] shrink-0 flex items-center justify-between gap-3 px-3 bg-surface border-b border-border z-30">
      {/* Left: Brand + Search + Active Quote */}
      <div className="flex items-center gap-3 min-w-0">
        <button
          ref={brandBtnRef}
          type="button"
          onClick={toggleBuildInfo}
          aria-expanded={buildInfoOpen}
          aria-label={`PulseTA v${BUILD_INFO.version} build info`}
          title="View version and build information"
          className="flex items-center gap-1.5 shrink-0 select-none rounded-lg px-1.5 py-1 -ml-1.5 hover:bg-surface-hover transition-colors text-left cursor-pointer"
        >
          <div className="w-7 h-7 rounded-lg bg-accent/15 border border-accent/30 flex items-center justify-center text-accent shrink-0">
            <Activity className="w-4 h-4 stroke-[2.2]" />
          </div>
          <div className="hidden sm:flex flex-col leading-none">
            <span className="font-semibold tracking-tight text-sm leading-tight">
              Pulse<span className="text-accent">TA</span>
            </span>
            <span className="text-[9px] font-mono text-fg-subtle leading-tight mt-[1px] tabular-nums whitespace-nowrap">
              v{BUILD_INFO.version} · {BUILD_INFO.commit}
            </span>
          </div>
        </button>

        {/* Ticker Search */}
        <div ref={wrapperRef} className="relative">
          <button
            type="button"
            onClick={() => {
              setSearchOpen(true);
              setTimeout(() => inputRef.current?.focus(), 0);
            }}
            className="flex items-center gap-2 h-8 px-2.5 rounded-lg bg-surface-2 hover:bg-surface-hover border border-border text-sm transition-colors cursor-pointer min-w-[140px] sm:min-w-[180px]"
          >
            <Search className="w-3.5 h-3.5 text-fg-subtle shrink-0" />
            <span className="font-mono font-semibold text-fg tracking-wide">{symbol}</span>
            {!isTouch && (
              <span className="ml-auto hidden sm:inline text-[10px] font-mono text-fg-subtle border border-border rounded px-1">
                ⌘K
              </span>
            )}
          </button>

          {searchOpen && (
            <div className="absolute left-0 top-[calc(100%+6px)] w-[340px] max-w-[90vw] rounded-xl bg-surface border border-border-strong shadow-2xl overflow-hidden z-50">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handlePick(results[0]?.symbol || query);
                }}
                className="flex items-center gap-2 px-3 py-2.5 border-b border-border"
              >
                <Search className="w-4 h-4 text-accent shrink-0" />
                <input
                  ref={inputRef}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search ticker or company (e.g. NVDA, BTC-USD)..."
                  className="flex-1 bg-transparent text-sm text-fg placeholder:text-fg-subtle outline-none"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    className="p-0.5 text-fg-subtle hover:text-fg"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </form>

              <div className="max-h-[300px] overflow-y-auto p-1.5">
                {!query.trim() ? (
                  renderEmptySearchPanel(false)
                ) : searching ? (
                  <div className="px-3 py-6 text-center text-xs text-fg-subtle">Searching open market symbols…</div>
                ) : results.length === 0 ? (
                  <div className="px-3 py-5 text-center text-xs text-fg-subtle">
                    Press Enter to load <span className="font-mono text-fg">{query.toUpperCase()}</span>
                  </div>
                ) : (
                  results.map((r) => (
                    <button
                      key={`${r.symbol}-${r.exchange}`}
                      type="button"
                      onClick={() => handlePick(r.symbol)}
                      className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg hover:bg-surface-hover text-left transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-semibold text-xs text-fg">{r.symbol}</span>
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-surface-2 text-fg-subtle">
                            {r.type}
                          </span>
                        </div>
                        <div className="text-xs text-fg-muted truncate">{r.name}</div>
                      </div>
                      <span className="text-[10px] text-fg-subtle shrink-0">{r.exchange}</span>
                    </button>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        {/* Watchlist Star */}
        <button
          type="button"
          onClick={onToggleWatch}
          className={`p-1.5 rounded-lg border transition-colors shrink-0 ${
            isWatched
              ? 'border-warn/40 bg-warn/10 text-warn'
              : 'border-transparent hover:bg-surface-hover text-fg-subtle hover:text-fg'
          }`}
          title={isWatched ? 'Remove from watchlist' : 'Add to watchlist'}
        >
          <Star className={`w-3.5 h-3.5 ${isWatched ? 'fill-current' : ''}`} />
        </button>

        {/* Compact Live Quote Strip */}
        {quote && (
          <div className="flex items-center gap-3 min-w-0 border-l border-border pl-3">
            <div className="hidden lg:flex flex-col min-w-0 max-w-[180px]">
              <span className="text-xs font-medium text-fg truncate leading-tight">{quote.shortName}</span>
              <span className="text-[10px] text-fg-subtle flex items-center gap-1.5 leading-tight">
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    quote.marketState === 'OPEN'
                      ? 'bg-bull animate-pulse'
                      : quote.marketState === 'PRE' || quote.marketState === 'POST'
                        ? 'bg-warn'
                        : 'bg-fg-subtle'
                  }`}
                />
                {quote.exchangeCode || quote.exchange} · {quote.marketState}
              </span>
            </div>

            <div className="flex items-baseline gap-2 shrink-0">
              <span className="font-mono font-semibold text-base tabular-nums tracking-tight text-fg">
                {curr}
                {formatPrice(quote.price, priceHint)}
              </span>
              <span
                className={`font-mono text-xs font-medium tabular-nums ${
                  isUp ? 'text-bull' : 'text-bear'
                }`}
              >
                {formatSignedPrice(quote.change, priceHint)} ({formatPercent(quote.changePercent)})
              </span>
            </div>

            <div className="hidden xl:flex items-center gap-3 text-[11px] text-fg-subtle border-l border-border pl-3">
              <div>
                <span className="mr-1">Vol</span>
                <span className="font-mono text-fg-muted tabular-nums">{formatVolume(quote.volume)}</span>
              </div>
              {quote.fiftyTwoWeekLow != null && quote.fiftyTwoWeekHigh != null && (
                <div>
                  <span className="mr-1">52W</span>
                  <span className="font-mono text-fg-muted tabular-nums">
                    {formatPrice(quote.fiftyTwoWeekLow, priceHint)}–{formatPrice(quote.fiftyTwoWeekHigh, priceHint)}
                  </span>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Right Controls */}
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className="h-8 w-8 rounded-lg flex items-center justify-center hover:bg-surface-hover text-fg-muted hover:text-fg transition-colors disabled:opacity-50"
          title="Refresh live quote"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-accent' : ''}`} />
        </button>

        {onToggleAlerts && (
          <button
            type="button"
            onClick={(e) => onToggleAlerts(e.currentTarget.getBoundingClientRect())}
            className="relative h-8 w-8 rounded-lg flex items-center justify-center hover:bg-surface-hover text-fg-muted hover:text-fg transition-colors"
            title="Price & RSI alerts"
            aria-label="Price and RSI alerts"
          >
            <Bell className="w-3.5 h-3.5" />
            {(triggeredAlertCount > 0 || alertCount > 0) && (
              <span
                className={`absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full ${
                  triggeredAlertCount > 0 ? 'bg-warn animate-pulse' : 'bg-accent'
                }`}
              />
            )}
          </button>
        )}

        <button
          type="button"
          onClick={onToggleTheme}
          className="h-8 w-8 rounded-lg flex items-center justify-center hover:bg-surface-hover text-fg-muted hover:text-fg transition-colors"
          title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
        >
          {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
        </button>

        {authAvailable && (
          authUser ? (
            <button
              ref={accountBtnRef}
              type="button"
              onClick={toggleAccountMenu}
              className="h-8 px-2 rounded-lg flex items-center gap-1.5 text-xs font-medium border border-accent/30 bg-accent-soft text-accent hover:bg-accent/20 transition-colors"
              title={`Workspace signed in as ${authUser.displayName} (${syncLabel})`}
            >
              <span className="w-4 h-4 rounded-full bg-accent/25 flex items-center justify-center text-[10px] font-bold uppercase">
                {(authUser.displayName || authUser.username).slice(0, 1)}
              </span>
              <span className="hidden lg:inline max-w-[96px] truncate">{authUser.displayName}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onOpenAuth?.()}
              className="h-8 px-2.5 rounded-lg flex items-center gap-1.5 text-xs font-medium border border-border hover:bg-surface-hover text-fg-muted hover:text-fg transition-colors"
              title="Sign in to save your workspace per user"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span className="hidden lg:inline">Sign In</span>
            </button>
          )
        )}

        <button
          type="button"
          onClick={onToggleDrawer}
          className={`h-8 px-2.5 rounded-lg flex items-center gap-1.5 text-xs font-medium border transition-colors ${
            drawerOpen
              ? 'bg-accent-soft border-accent/30 text-accent'
              : 'bg-transparent border-border hover:bg-surface-hover text-fg-muted hover:text-fg'
          }`}
          title="Toggle Technical Analysis Panel"
        >
          <PanelRight className="w-3.5 h-3.5" />
          <span className="hidden md:inline">Analysis</span>
        </button>
      </div>
      {buildInfoPopover}
      {accountPopover}
    </header>
  );
}
