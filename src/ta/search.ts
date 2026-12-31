import type { IndicatorCategory, IndicatorDef } from '../types/market';

function matchScore(def: IndicatorDef, q: string): number {
  const id = def.id.toLowerCase();
  const short = def.shortName.toLowerCase();
  const name = def.name.toLowerCase();
  const desc = def.description.toLowerCase();

  if (id === q || short === q || name === q) return 0;
  if (id.startsWith(q) || short.startsWith(q) || name.startsWith(q)) return 1;
  const boundaryRe = new RegExp(`(^|[^a-z0-9])${q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i');
  if (boundaryRe.test(name) || boundaryRe.test(short)) return 2;
  if (name.includes(q) || short.includes(q)) return 3;
  if (desc.includes(q)) return 4;
  return 99;
}

export function rankIndicators(
  defs: IndicatorDef[],
  query: string,
  category: 'all' | IndicatorCategory = 'all',
): IndicatorDef[] {
  const q = query.trim().toLowerCase();
  const byCat = defs.filter((d) => category === 'all' || d.category === category);
  if (!q) return byCat;
  return byCat
    .map((def, idx) => ({ def, idx, score: matchScore(def, q) }))
    .filter((entry) => entry.score < 99)
    .sort((a, b) => a.score - b.score || a.idx - b.idx)
    .map((entry) => entry.def);
}
