import { BarChart3, Building2, CandlestickChart, Gauge, Sparkles, Star } from 'lucide-react';
import type { AnalysisTabId } from './AnalysisDrawer';

export type MobileTabId = 'chart' | AnalysisTabId;

interface MobileBottomNavProps {
  activeTab: MobileTabId;
  onSelectTab: (tab: MobileTabId) => void;
  patternCount?: number;
}

const ITEMS: {
  id: MobileTabId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'chart', label: 'Chart', icon: CandlestickChart },
  { id: 'summary', label: 'Summary', icon: Gauge },
  { id: 'signals', label: 'Signals', icon: Sparkles },
  { id: 'stats', label: 'Stats', icon: BarChart3 },
  { id: 'company', label: 'Info', icon: Building2 },
  { id: 'watchlist', label: 'Watch', icon: Star },
];

export function MobileBottomNav({ activeTab, onSelectTab, patternCount }: MobileBottomNavProps) {
  return (
    <nav
      aria-label="Primary navigation"
      className="md:hidden shrink-0 bg-surface border-t border-border pb-safe z-30 select-none"
    >
      <div className="grid grid-cols-6 h-[52px]">
        {ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              aria-current={active ? 'page' : undefined}
              className={`relative flex flex-col items-center justify-center gap-0.5 transition-colors ${
                active ? 'text-accent' : 'text-fg-subtle hover:text-fg-muted'
              }`}
            >
              {active && (
                <span className="absolute top-0 inset-x-4 h-[2px] rounded-full bg-accent" />
              )}
              <div className="relative">
                <Icon className="w-[18px] h-[18px]" />
                {item.id === 'signals' && patternCount != null && patternCount > 0 && (
                  <span className="absolute -top-1 -right-2 min-w-[14px] h-[14px] px-0.5 rounded-full bg-warn/20 text-warn text-[9px] font-mono font-semibold flex items-center justify-center leading-none">
                    {patternCount > 9 ? '9+' : patternCount}
                  </span>
                )}
              </div>
              <span className="text-[10px] font-medium leading-none">{item.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
