import { useEffect, useMemo, useState } from 'react';
import { BookmarkPlus, Check, Layers, Plus, Search, Settings2, Trash2, X } from 'lucide-react';
import type { ActiveIndicator, IndicatorCategory, IndicatorDef } from '../types/market';
import type { SavedLayout } from '../types/workspace';
import { INDICATOR_MAP, INDICATOR_REGISTRY } from '../ta/registry';
import { rankIndicators } from '../ta/search';
import { getIndicatorEducation } from '../ta/education';
import { useViewport } from '../hooks/useViewport';
import { InfoTooltip } from './InfoTooltip';

interface IndicatorsModalProps {
  open: boolean;
  active: ActiveIndicator[];
  savedLayouts?: SavedLayout[];
  onClose: () => void;
  onAdd: (def: IndicatorDef) => void;
  onRemove: (uid: string) => void;
  onConfigure: (uid: string) => void;
  onApplyPreset: (preset: 'trend' | 'momentum' | 'volatility' | 'clear') => void;
  onSaveLayout?: (name: string) => void;
  onApplyLayout?: (layout: SavedLayout) => void;
  onDeleteLayout?: (id: string) => void;
}

const CATEGORIES: { id: 'all' | IndicatorCategory; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'overlay', label: 'Overlays' },
  { id: 'oscillator', label: 'Oscillators' },
  { id: 'volume', label: 'Volume' },
  { id: 'volatility', label: 'Volatility' },
];

export function IndicatorsModal({
  open,
  active,
  savedLayouts = [],
  onClose,
  onAdd,
  onRemove,
  onConfigure,
  onApplyPreset,
  onSaveLayout,
  onApplyLayout,
  onDeleteLayout,
}: IndicatorsModalProps) {
  const { isMobile, isTouch } = useViewport();
  const [query, setQuery] = useState('');
  const [cat, setCat] = useState<'all' | IndicatorCategory>('all');
  const [mobileSection, setMobileSection] = useState<'catalog' | 'active'>('catalog');
  const [layoutName, setLayoutName] = useState('');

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

  const filtered = useMemo(
    () => rankIndicators(INDICATOR_REGISTRY, query, cat),
    [query, cat],
  );

  const activeCountById = useMemo(() => {
    const map = new Map<string, number>();
    for (const a of active) map.set(a.id, (map.get(a.id) || 0) + 1);
    return map;
  }, [active]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-[2px] p-0 sm:p-4" onClick={onClose}>
      <div
        className="w-full h-[100dvh] sm:h-auto sm:max-w-[780px] sm:max-h-[84vh] rounded-none sm:rounded-2xl bg-surface border-0 sm:border border-border-strong shadow-2xl flex flex-col overflow-hidden pt-safe pb-safe"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-border shrink-0">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-accent" />
            <h2 className="text-sm font-semibold text-fg">Technical Indicators</h2>
            <span className="text-[11px] font-mono text-fg-subtle">{INDICATOR_REGISTRY.length} tools</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-surface-hover text-fg-muted hover:text-fg"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mobile Segmented Tabs: Catalog / Active */}
        <div className="grid grid-cols-2 gap-1 p-2 border-b border-border bg-surface-2/40 md:hidden shrink-0">
          <button
            type="button"
            onClick={() => setMobileSection('catalog')}
            className={`h-9 rounded-lg text-xs font-semibold transition-colors ${
              mobileSection === 'catalog'
                ? 'bg-accent text-white shadow-xs'
                : 'text-fg-muted hover:text-fg hover:bg-surface-hover'
            }`}
          >
            Catalog ({INDICATOR_REGISTRY.length})
          </button>
          <button
            type="button"
            onClick={() => setMobileSection('active')}
            className={`h-9 rounded-lg text-xs font-semibold transition-colors ${
              mobileSection === 'active'
                ? 'bg-accent text-white shadow-xs'
                : 'text-fg-muted hover:text-fg hover:bg-surface-hover'
            }`}
          >
            Active ({active.length})
          </button>
        </div>

        {/* Search + Quick Presets */}
        <div className={`px-4 py-2.5 border-b border-border flex-col sm:flex-row sm:items-center gap-2.5 shrink-0 ${
          isMobile && mobileSection === 'active' ? 'hidden' : 'flex'
        }`}>
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-fg-subtle absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              autoFocus={!isTouch}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search SMA, RSI, MACD, Ichimoku, Supertrend, Volume Profile…"
              className="w-full h-10 sm:h-8 pl-8 pr-3 rounded-lg bg-surface-2 border border-border text-base sm:text-xs text-fg placeholder:text-fg-subtle outline-none focus:border-accent"
            />
          </div>
          <div className="flex items-center gap-1.5 sm:gap-1 shrink-0 text-[11px] overflow-x-auto no-scrollbar">
            <button
              type="button"
              onClick={() => onApplyPreset('trend')}
              className="h-8 sm:h-auto px-2.5 sm:px-2 py-1 rounded-md bg-surface-2 hover:bg-accent-soft hover:text-accent text-fg-muted transition-colors shrink-0"
            >
              Trend Pack
            </button>
            <button
              type="button"
              onClick={() => onApplyPreset('momentum')}
              className="h-8 sm:h-auto px-2.5 sm:px-2 py-1 rounded-md bg-surface-2 hover:bg-accent-soft hover:text-accent text-fg-muted transition-colors shrink-0"
            >
              Momentum
            </button>
            <button
              type="button"
              onClick={() => onApplyPreset('volatility')}
              className="h-8 sm:h-auto px-2.5 sm:px-2 py-1 rounded-md bg-surface-2 hover:bg-accent-soft hover:text-accent text-fg-muted transition-colors shrink-0"
            >
              Volatility
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden">
          {/* Categories + List */}
          <div className={`flex-1 flex-col min-w-0 overflow-hidden ${
            isMobile && mobileSection === 'active' ? 'hidden' : 'flex'
          }`}>
            <div className="flex items-center gap-1 px-4 py-2 border-b border-border overflow-x-auto no-scrollbar shrink-0">
              {CATEGORIES.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setCat(c.id)}
                  className={`h-8 sm:h-auto px-3 sm:px-2.5 py-1 rounded-md text-xs font-medium transition-colors shrink-0 ${
                    cat === c.id
                      ? 'bg-accent text-white'
                      : 'text-fg-muted hover:bg-surface-hover hover:text-fg'
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-y-auto p-2 space-y-0.5">
              {filtered.map((def) => {
                const count = activeCountById.get(def.id) || 0;
                return (
                  <div
                    key={def.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => onAdd(def)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onAdd(def);
                      }
                    }}
                    className="w-full min-h-[48px] sm:min-h-0 flex items-center justify-between gap-3 px-3 py-2.5 sm:py-2 rounded-lg hover:bg-surface-hover text-left transition-colors group cursor-pointer outline-none focus-visible:ring-1 focus-visible:ring-accent/60"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ background: def.defaultColor }}
                        />
                        <span className="text-xs font-semibold text-fg">{def.name}</span>
                        {!def.name.toLowerCase().includes(def.shortName.toLowerCase()) && (
                          <span className="text-[10px] font-mono font-semibold px-1 py-0 rounded bg-accent-soft text-accent">
                            {def.shortName}
                          </span>
                        )}
                        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-surface-2 text-fg-subtle uppercase">
                          {def.placement === 'main' ? 'Overlay' : def.placement === 'volume-profile' ? 'Profile' : 'Pane'}
                        </span>
                        <InfoTooltip
                          entry={getIndicatorEducation(def)}
                          trigger="icon"
                          iconVisibility="group-hover"
                          placement="right"
                        />
                      </div>
                      <p className="text-[11px] text-fg-subtle truncate mt-0.5 pl-4">{def.description}</p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {count > 0 && (
                        <span className="inline-flex items-center gap-0.5 text-[10px] font-mono px-1.5 py-0.5 rounded bg-bull/15 text-bull">
                          <Check className="w-2.5 h-2.5" /> {count}
                        </span>
                      )}
                      <span className="w-7 h-7 sm:w-6 sm:h-6 rounded-md flex items-center justify-center bg-surface-2 group-hover:bg-accent group-hover:text-white text-fg-muted transition-colors">
                        <Plus className="w-3.5 h-3.5" />
                      </span>
                    </div>
                  </div>
                );
              })}
              {filtered.length === 0 && (
                <div className="py-10 text-center text-xs text-fg-subtle">No matching indicators found.</div>
              )}
            </div>
          </div>

          {/* Right: Active Indicators & Saved Layouts */}
          <div className={`w-full md:w-[250px] shrink-0 border-t-0 md:border-l border-border bg-surface-2/40 flex-col flex-1 md:flex-none min-h-0 ${
            isMobile && mobileSection !== 'active' ? 'hidden' : 'flex'
          }`}>
            <div className="flex items-center justify-between px-3 py-2.5 md:py-2 border-b border-border shrink-0">
              <span className="text-[11px] font-semibold text-fg-muted uppercase tracking-wider">
                Active ({active.length})
              </span>
              {active.length > 0 && (
                <button
                  type="button"
                  onClick={() => onApplyPreset('clear')}
                  className="text-xs md:text-[10px] text-fg-subtle hover:text-bear transition-colors"
                >
                  Clear all
                </button>
              )}
            </div>
            <div className="flex-1 overflow-y-auto p-2 space-y-1.5 md:space-y-1">
              {active.length === 0 ? (
                <div className="text-[11px] text-fg-subtle text-center py-6 px-2">
                  Tap any indicator in the catalog to add it to your chart.
                </div>
              ) : (
                active.map((a) => {
                  const def = INDICATOR_MAP.get(a.id);
                  if (!def) return null;
                  const summary = Object.values(a.params).join(', ');
                  return (
                    <div
                      key={a.uid}
                      className="group min-h-[48px] sm:min-h-0 flex items-center justify-between gap-1.5 px-3 sm:px-2 py-2 sm:py-1.5 rounded-lg bg-surface border border-border text-xs"
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="w-2 h-2 rounded-full shrink-0" style={{ background: a.color }} />
                        <InfoTooltip
                          entry={getIndicatorEducation(def)}
                          trigger="label"
                          placement="left"
                          className="font-medium text-fg truncate"
                        >
                          {def.shortName}
                        </InfoTooltip>
                        {summary && <span className="text-[10px] font-mono text-fg-subtle truncate">({summary})</span>}
                      </div>
                      <div className="flex items-center gap-1 sm:gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => onConfigure(a.uid)}
                          className="p-2 sm:p-1 rounded hover:bg-surface-hover text-fg-subtle hover:text-fg"
                          title="Parameters"
                        >
                          <Settings2 className="w-4 h-4 sm:w-3 sm:h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onRemove(a.uid)}
                          className="p-2 sm:p-1 rounded hover:bg-surface-hover text-fg-subtle hover:text-bear"
                          title="Remove"
                        >
                          <Trash2 className="w-4 h-4 sm:w-3 sm:h-3" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {onSaveLayout && (
              <div className="border-t border-border p-2.5 space-y-2 shrink-0 bg-surface/60">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-fg-subtle flex items-center gap-1.5">
                  <BookmarkPlus className="w-3 h-3 text-accent" />
                  Saved Layouts ({savedLayouts.length})
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const trimmed = layoutName.trim();
                    if (!trimmed) return;
                    onSaveLayout(trimmed);
                    setLayoutName('');
                  }}
                  className="flex items-center gap-1.5"
                >
                  <input
                    type="text"
                    maxLength={28}
                    value={layoutName}
                    onChange={(e) => setLayoutName(e.target.value)}
                    placeholder="Save current setup…"
                    className="flex-1 min-w-0 h-8 sm:h-7 px-2 rounded-md bg-surface-2 border border-border text-base sm:text-[11px] text-fg placeholder:text-fg-subtle outline-none focus:border-accent"
                  />
                  <button
                    type="submit"
                    disabled={!layoutName.trim()}
                    className="h-8 sm:h-7 px-2 rounded-md bg-accent hover:bg-accent/90 text-white text-[11px] font-medium disabled:opacity-40 shrink-0"
                  >
                    Save
                  </button>
                </form>
                {savedLayouts.length > 0 && (
                  <div className="max-h-[110px] overflow-y-auto space-y-1">
                    {savedLayouts.map((layout) => (
                      <div
                        key={layout.id}
                        className="flex items-center justify-between gap-1 rounded-md bg-surface border border-border px-2 py-1 text-[11px]"
                      >
                        <button
                          type="button"
                          onClick={() => onApplyLayout?.(layout)}
                          className="min-w-0 flex-1 text-left font-medium text-fg hover:text-accent truncate"
                          title={`Load "${layout.name}" (${layout.indicators.length} indicators, ${layout.chartType})`}
                        >
                          {layout.name}
                          <span className="ml-1 text-[9px] font-mono text-fg-subtle">
                            {layout.indicators.length}
                          </span>
                        </button>
                        {onDeleteLayout && (
                          <button
                            type="button"
                            onClick={() => onDeleteLayout(layout.id)}
                            aria-label={`Delete layout ${layout.name}`}
                            className="p-0.5 text-fg-subtle hover:text-bear shrink-0"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
