import { useEffect, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { Bell, BellOff, BellRing, Plus, RotateCcw, Trash2, X } from 'lucide-react';
import type { PriceAlert, PriceAlertKind } from '../types/workspace';
import { formatAlertLabel } from '../utils/alerts';

interface AlertsPopoverProps {
  open: boolean;
  anchorRect: DOMRect | null;
  isMobile?: boolean;
  symbol: string;
  currentPrice: number | null;
  currentRsi14: number | null;
  priceHint?: number;
  alertsBySymbol: Record<string, PriceAlert[]>;
  notificationsEnabled: boolean;
  onToggleNotifications: () => void;
  onAddAlert: (alert: Omit<PriceAlert, 'id' | 'active' | 'triggeredAt' | 'createdAt'>) => void;
  onRearmAlert: (symbol: string, id: string) => void;
  onDeleteAlert: (symbol: string, id: string) => void;
  onSelectSymbol?: (symbol: string) => void;
  onClose: () => void;
}

const KIND_OPTIONS: { id: PriceAlertKind; label: string }[] = [
  { id: 'price-above', label: 'Price ≥' },
  { id: 'price-below', label: 'Price ≤' },
  { id: 'rsi-above', label: 'RSI ≥' },
  { id: 'rsi-below', label: 'RSI ≤' },
];

export function AlertsPopover({
  open,
  anchorRect,
  isMobile = false,
  symbol,
  currentPrice,
  currentRsi14,
  priceHint = 2,
  alertsBySymbol,
  notificationsEnabled,
  onToggleNotifications,
  onAddAlert,
  onRearmAlert,
  onDeleteAlert,
  onSelectSymbol,
  onClose,
}: AlertsPopoverProps) {
  const [scope, setScope] = useState<'symbol' | 'all'>('symbol');
  const [kind, setKind] = useState<PriceAlertKind>('price-above');
  const [threshold, setThreshold] = useState('');
  const [note, setNote] = useState('');

  useEffect(() => {
    if (!open) return;
    if (kind === 'price-above') {
      setThreshold(currentPrice != null ? (currentPrice * 1.02).toFixed(Math.max(2, priceHint)) : '');
    } else if (kind === 'price-below') {
      setThreshold(currentPrice != null ? (currentPrice * 0.98).toFixed(Math.max(2, priceHint)) : '');
    } else if (kind === 'rsi-above') {
      setThreshold('70');
    } else {
      setThreshold('30');
    }
  }, [open, kind, symbol, currentPrice, priceHint]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const currentAlerts = alertsBySymbol[symbol] || [];
  const allAlerts = Object.entries(alertsBySymbol).flatMap(([sym, list]) =>
    list.map((a) => ({ ...a, symbol: sym })),
  );
  const shownAlerts = (scope === 'symbol' ? currentAlerts : allAlerts).sort(
    (a, b) => Number(Boolean(b.triggeredAt)) - Number(Boolean(a.triggeredAt)) || b.createdAt - a.createdAt,
  );

  const handleCreate = (e: FormEvent) => {
    e.preventDefault();
    const num = Number(threshold);
    if (!Number.isFinite(num) || num <= 0) return;
    onAddAlert({
      symbol,
      kind,
      threshold: num,
      note: note.trim() || undefined,
    });
    setNote('');
  };

  const posStyle = (() => {
    if (isMobile) return undefined;
    const w = 320;
    const left = anchorRect
      ? Math.max(8, Math.min(anchorRect.right - w, window.innerWidth - w - 8))
      : Math.max(8, window.innerWidth - w - 12);
    const top = anchorRect ? anchorRect.bottom + 6 : 56;
    return { top, left };
  })();

  const canNotify = typeof window !== 'undefined' && 'Notification' in window;

  const content = (
    <div className="space-y-3" data-alerts-popover="true">
      <div className="flex items-center justify-between gap-2 pb-2 border-b border-border">
        <div className="flex items-center gap-2">
          <Bell className="w-4 h-4 text-warn" />
          <div>
            <h3 className="text-xs font-semibold text-fg leading-tight">Price & RSI Alerts</h3>
            <p className="text-[10px] text-fg-subtle leading-tight">
              Checked live while PulseTA is open
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1">
          {canNotify && (
            <button
              type="button"
              onClick={onToggleNotifications}
              title={notificationsEnabled ? 'Disable browser notifications' : 'Enable browser notifications'}
              aria-label={notificationsEnabled ? 'Disable browser notifications' : 'Enable browser notifications'}
              className={`p-1.5 rounded-lg border transition-colors ${
                notificationsEnabled
                  ? 'border-accent/40 bg-accent-soft text-accent'
                  : 'border-transparent text-fg-subtle hover:text-fg hover:bg-surface-hover'
              }`}
            >
              {notificationsEnabled ? <BellRing className="w-3.5 h-3.5" /> : <BellOff className="w-3.5 h-3.5" />}
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close alerts"
            className="p-1.5 rounded-lg text-fg-subtle hover:text-fg hover:bg-surface-hover"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Create form */}
      <form onSubmit={handleCreate} className="space-y-2 rounded-xl bg-surface-2/60 border border-border p-2.5">
        <div className="flex items-center justify-between text-[10px]">
          <span className="font-semibold text-fg">New alert for {symbol}</span>
          <span className="font-mono text-fg-subtle tabular-nums">
            {currentPrice != null ? `$${currentPrice.toFixed(Math.max(2, priceHint))}` : '—'}
            {currentRsi14 != null ? ` · RSI ${currentRsi14.toFixed(1)}` : ''}
          </span>
        </div>
        <div className="grid grid-cols-4 gap-1">
          {KIND_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setKind(opt.id)}
              className={`h-7 rounded-md text-[10px] font-medium border transition-colors ${
                kind === opt.id
                  ? 'bg-accent-soft border-accent/40 text-accent'
                  : 'bg-surface border-border text-fg-muted hover:text-fg'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1.5">
          <input
            type="number"
            step="any"
            required
            aria-label="Alert threshold"
            value={threshold}
            onChange={(e) => setThreshold(e.target.value)}
            placeholder={kind.startsWith('rsi') ? 'e.g. 30' : 'Target price'}
            className="w-[100px] h-9 sm:h-8 px-2 rounded-lg bg-surface border border-border font-mono text-base sm:text-xs text-fg outline-none focus:border-accent"
          />
          <input
            type="text"
            maxLength={40}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Optional note…"
            className="flex-1 min-w-0 h-9 sm:h-8 px-2 rounded-lg bg-surface border border-border text-base sm:text-xs text-fg placeholder:text-fg-subtle outline-none focus:border-accent"
          />
          <button
            type="submit"
            aria-label="Add alert"
            className="h-9 sm:h-8 px-2.5 rounded-lg bg-accent hover:bg-accent/90 text-white text-xs font-medium flex items-center gap-1 shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        </div>
      </form>

      {/* Scope toggle */}
      <div className="flex items-center justify-between gap-2">
        <div className="inline-flex rounded-lg bg-surface-2 border border-border p-0.5 text-[10px] font-medium">
          <button
            type="button"
            onClick={() => setScope('symbol')}
            className={`px-2 py-1 rounded-md transition-colors ${
              scope === 'symbol' ? 'bg-surface text-fg shadow-xs' : 'text-fg-muted hover:text-fg'
            }`}
          >
            {symbol} ({currentAlerts.length})
          </button>
          <button
            type="button"
            onClick={() => setScope('all')}
            className={`px-2 py-1 rounded-md transition-colors ${
              scope === 'all' ? 'bg-surface text-fg shadow-xs' : 'text-fg-muted hover:text-fg'
            }`}
          >
            All ({allAlerts.length})
          </button>
        </div>
        <span className="text-[10px] text-fg-subtle">
          Price alerts plot on chart
        </span>
      </div>

      {/* Alert list */}
      <div className="max-h-[220px] overflow-y-auto space-y-1.5 pr-0.5">
        {shownAlerts.length === 0 ? (
          <div className="py-5 text-center text-[11px] text-fg-subtle">
            No alerts configured{scope === 'symbol' ? ` for ${symbol}` : ''}.
          </div>
        ) : (
          shownAlerts.map((a) => {
            const fired = Boolean(a.triggeredAt);
            return (
              <div
                key={a.id}
                className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-[11px] ${
                  fired
                    ? 'bg-warn/10 border-warn/40'
                    : a.active
                      ? 'bg-surface-2/40 border-border'
                      : 'bg-surface-2/20 border-border opacity-60'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    {scope === 'all' && (
                      <button
                        type="button"
                        onClick={() => {
                          onSelectSymbol?.(a.symbol);
                          onClose();
                        }}
                        className="font-mono font-semibold text-accent hover:underline"
                      >
                        {a.symbol}
                      </button>
                    )}
                    <span className="font-mono font-semibold text-fg">
                      {formatAlertLabel(a, priceHint)}
                    </span>
                    {fired && (
                      <span className="text-[9px] font-semibold uppercase px-1 py-0.5 rounded bg-warn/20 text-warn">
                        Hit
                      </span>
                    )}
                  </div>
                  {a.note && <div className="text-[10px] text-fg-subtle truncate">{a.note}</div>}
                </div>
                <div className="flex items-center gap-0.5 shrink-0">
                  {fired && (
                    <button
                      type="button"
                      onClick={() => onRearmAlert(a.symbol, a.id)}
                      title="Re-arm alert"
                      aria-label="Re-arm alert"
                      className="p-1 rounded text-fg-subtle hover:text-accent hover:bg-surface-hover"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onDeleteAlert(a.symbol, a.id)}
                    title="Delete alert"
                    aria-label="Delete alert"
                    className="p-1 rounded text-fg-subtle hover:text-bear hover:bg-bear/10"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );

  if (isMobile) {
    return createPortal(
      <>
        <div className="fixed inset-0 z-[125] bg-black/45 backdrop-blur-[1px]" onClick={onClose} />
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Price and RSI alerts"
          className="fixed inset-x-0 bottom-0 z-[126] rounded-t-2xl bg-surface border-t border-border-strong shadow-2xl p-4 pb-safe max-h-[85dvh] overflow-y-auto"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="w-10 h-1 rounded-full bg-border-strong mx-auto mb-3" />
          {content}
        </div>
      </>,
      document.body,
    );
  }

  return createPortal(
    <div
      role="dialog"
      aria-label="Price and RSI alerts"
      style={posStyle}
      className="fixed z-[118] w-[320px] rounded-xl bg-surface border border-border-strong shadow-2xl p-3"
      onPointerDown={(e) => e.stopPropagation()}
    >
      {content}
    </div>,
    document.body,
  );
}
