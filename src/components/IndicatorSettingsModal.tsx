import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type { ActiveIndicator } from '../types/market';
import { INDICATOR_MAP } from '../ta/registry';
import { getIndicatorEducation } from '../ta/education';
import { InfoTooltip } from './InfoTooltip';

interface IndicatorSettingsModalProps {
  indicator: ActiveIndicator | null;
  onClose: () => void;
  onSave: (uid: string, params: Record<string, number | string>, color: string) => void;
}

const COLORS = [
  '#3b82f6', '#22c55e', '#ef4444', '#f59e0b', '#a855f7',
  '#06b6d4', '#ec4899', '#14b8a6', '#eab308', '#94a3b8',
];

export function IndicatorSettingsModal({ indicator, onClose, onSave }: IndicatorSettingsModalProps) {
  const [params, setParams] = useState<Record<string, number | string>>({});
  const [color, setColor] = useState('#3b82f6');

  useEffect(() => {
    if (indicator) {
      setParams({ ...indicator.params });
      setColor(indicator.color);
    }
  }, [indicator]);

  useEffect(() => {
    if (!indicator) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [indicator, onClose]);

  if (!indicator) return null;
  const def = INDICATOR_MAP.get(indicator.id);
  if (!def) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave(indicator.uid, params, color);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-[2px] p-0 sm:p-4" onClick={onClose}>
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-[340px] rounded-t-2xl sm:rounded-2xl bg-surface border border-border-strong shadow-2xl overflow-hidden pb-safe"
      >
        <div className="w-10 h-1 rounded-full bg-border-strong mx-auto mt-2.5 sm:hidden" />
        <div className="flex items-center justify-between px-4 py-3 border-b border-border">
          <div>
            <div className="flex items-center gap-1.5">
              <h3 className="text-sm font-semibold text-fg">{def.name}</h3>
              <InfoTooltip entry={getIndicatorEducation(def)} trigger="icon" placement="bottom" />
            </div>
            <p className="text-[11px] text-fg-subtle">Customize inputs and color</p>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-surface-hover text-fg-muted">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3.5">
          {def.params.map((p) => (
            <div key={p.key} className="flex items-center justify-between gap-3">
              <label className="text-xs text-fg-muted">{p.label}</label>
              {p.type === 'select' ? (
                <select
                  value={String(params[p.key] ?? p.defaultValue)}
                  onChange={(e) => setParams((prev) => ({ ...prev, [p.key]: e.target.value }))}
                  className="h-10 sm:h-8 w-36 px-2.5 sm:px-2 rounded-lg bg-surface-2 border border-border text-base sm:text-xs text-fg outline-none focus:border-accent"
                >
                  {p.options?.map((o) => (
                    <option key={o.value} value={o.value} className="bg-surface text-fg">
                      {o.label}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type="number"
                  min={p.min}
                  max={p.max}
                  step={p.step ?? 1}
                  value={params[p.key] ?? p.defaultValue}
                  onChange={(e) => setParams((prev) => ({ ...prev, [p.key]: Number(e.target.value) }))}
                  className="h-10 sm:h-8 w-28 px-2.5 rounded-lg bg-surface-2 border border-border text-base sm:text-xs font-mono text-fg text-right outline-none focus:border-accent"
                />
              )}
            </div>
          ))}

          <div>
            <label className="text-xs text-fg-muted block mb-2">Primary Color</label>
            <div className="grid grid-cols-5 gap-2.5 w-fit">
              {COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setColor(c)}
                  className={`w-8 h-8 sm:w-6 sm:h-6 rounded-full transition-transform ${
                    color === c ? 'ring-2 ring-offset-2 ring-offset-surface ring-fg scale-110' : 'hover:scale-105'
                  }`}
                  style={{ background: c }}
                />
              ))}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 px-4 py-3 border-t border-border bg-surface-2/40">
          <button
            type="button"
            onClick={onClose}
            className="h-10 sm:h-8 px-4 sm:px-3 rounded-lg text-xs font-medium text-fg-muted hover:bg-surface-hover transition-colors"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="h-10 sm:h-8 px-5 sm:px-4 rounded-lg bg-accent hover:opacity-90 text-white text-xs font-medium transition-opacity"
          >
            Apply
          </button>
        </div>
      </form>
    </div>
  );
}
