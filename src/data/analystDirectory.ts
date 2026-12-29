import type { AnalystSentiment } from '../types/market';

export interface AnalystFirmInfo {
  canonicalName: string;
  tier: 'tier1' | 'research';
  url: string;
  aliases: string[];
}

export interface NotableAnalyst {
  name: string;
  firmCanonical: string;
  sector: string;
  sectorTags: string[];
  tipRanksUrl: string;
  firmUrl: string;
}

export interface AnalystPlatformLink {
  name: string;
  description: string;
  url: string;
  global: boolean;
}

export const ANALYST_FIRM_DIRECTORY: AnalystFirmInfo[] = [
  // Tier-1 Global Investment Banks
  {
    canonicalName: 'Goldman Sachs',
    tier: 'tier1',
    url: 'https://www.goldmansachs.com/insights/global-investment-research',
    aliases: ['Goldman Sachs', 'Goldman'],
  },
  {
    canonicalName: 'Morgan Stanley',
    tier: 'tier1',
    url: 'https://www.morganstanley.com/ideas',
    aliases: ['Morgan Stanley'],
  },
  {
    canonicalName: 'J.P. Morgan',
    tier: 'tier1',
    url: 'https://www.jpmorgan.com/insights/global-research',
    aliases: ['JP Morgan', 'J.P. Morgan', 'JPMorgan', 'JPMorgan Chase'],
  },
  {
    canonicalName: 'Bank of America',
    tier: 'tier1',
    url: 'https://business.bofa.com/en-us/content/global-research.html',
    aliases: ['B of A Securities', 'BofA Securities', 'Bank of America', 'BofA Global Research'],
  },
  {
    canonicalName: 'Citigroup',
    tier: 'tier1',
    url: 'https://www.citigroup.com/global/insights',
    aliases: ['Citigroup', 'Citi', 'Citibank'],
  },
  {
    canonicalName: 'UBS',
    tier: 'tier1',
    url: 'https://www.ubs.com/global/en/investment-bank/research.html',
    aliases: ['UBS', 'UBS Securities'],
  },
  {
    canonicalName: 'Barclays',
    tier: 'tier1',
    url: 'https://www.ib.barclays/research.html',
    aliases: ['Barclays', 'Barclays Capital'],
  },
  {
    canonicalName: 'Wells Fargo',
    tier: 'tier1',
    url: 'https://www.wellsfargo.com/cib/insights/',
    aliases: ['Wells Fargo', 'Wells Fargo Securities'],
  },
  {
    canonicalName: 'HSBC',
    tier: 'tier1',
    url: 'https://www.research.hsbc.com/',
    aliases: ['HSBC', 'HSBC Global Research'],
  },
  {
    canonicalName: 'Deutsche Bank',
    tier: 'tier1',
    url: 'https://research.db.com/',
    aliases: ['Deutsche Bank'],
  },
  {
    canonicalName: 'RBC Capital Markets',
    tier: 'tier1',
    url: 'https://www.rbccm.com/en/insights.page',
    aliases: ['RBC Capital', 'RBC Capital Markets', 'RBC'],
  },
  {
    canonicalName: 'BMO Capital Markets',
    tier: 'tier1',
    url: 'https://capitalmarkets.bmo.com/en/insights/',
    aliases: ['BMO Capital', 'BMO Capital Markets', 'BMO'],
  },
  {
    canonicalName: 'Mizuho Securities',
    tier: 'tier1',
    url: 'https://www.mizuhogroup.com/americas/insights',
    aliases: ['Mizuho', 'Mizuho Securities'],
  },
  {
    canonicalName: 'Scotiabank',
    tier: 'tier1',
    url: 'https://www.gbm.scotiabank.com/en/services/global-equity-research.html',
    aliases: ['Scotiabank', 'Scotia Capital'],
  },
  {
    canonicalName: 'BNP Paribas Exane',
    tier: 'tier1',
    url: 'https://globalmarkets.cib.bnpparibas/research/',
    aliases: ['BNP Paribas Exane', 'Exane BNP Paribas', 'BNP Paribas'],
  },
  {
    canonicalName: 'Nomura',
    tier: 'tier1',
    url: 'https://www.nomuraconnects.com/',
    aliases: ['Nomura', 'Nomura Securities'],
  },
  {
    canonicalName: 'Macquarie',
    tier: 'tier1',
    url: 'https://www.macquarie.com/us/en/insights.html',
    aliases: ['Macquarie', 'Macquarie Research'],
  },

  // Prominent Equity Research & Institutional Boutiques
  {
    canonicalName: 'Bernstein',
    tier: 'research',
    url: 'https://www.bernsteinresearch.com/',
    aliases: ['Bernstein', 'Sanford C. Bernstein', 'AllianceBernstein'],
  },
  {
    canonicalName: 'Evercore ISI',
    tier: 'research',
    url: 'https://www.evercore.com/capabilities/equities/',
    aliases: ['Evercore ISI Group', 'Evercore ISI', 'Evercore'],
  },
  {
    canonicalName: 'Jefferies',
    tier: 'research',
    url: 'https://www.jefferies.com/insights/',
    aliases: ['Jefferies', 'Jefferies Group'],
  },
  {
    canonicalName: 'Wedbush Securities',
    tier: 'research',
    url: 'https://www.wedbush.com/equities-research/',
    aliases: ['Wedbush', 'Wedbush Securities'],
  },
  {
    canonicalName: 'TD Cowen',
    tier: 'research',
    url: 'https://www.tdsecurities.com/ca/en/td-cowen',
    aliases: ['TD Cowen', 'Cowen', 'Cowen & Co'],
  },
  {
    canonicalName: 'Piper Sandler',
    tier: 'research',
    url: 'https://www.pipersandler.com/capabilities/equities/research',
    aliases: ['Piper Sandler', 'Piper Jaffray'],
  },
  {
    canonicalName: 'KeyBanc Capital Markets',
    tier: 'research',
    url: 'https://www.key.com/businesses-institutions/industry-expertise/equity-research.html',
    aliases: ['Keybanc', 'KeyBanc', 'KeyBanc Capital Markets'],
  },
  {
    canonicalName: 'Cantor Fitzgerald',
    tier: 'research',
    url: 'https://www.cantor.com/equities/research/',
    aliases: ['Cantor Fitzgerald'],
  },
  {
    canonicalName: 'Rosenblatt Securities',
    tier: 'research',
    url: 'https://www.rblt.com/research',
    aliases: ['Rosenblatt', 'Rosenblatt Securities'],
  },
  {
    canonicalName: 'Baird',
    tier: 'research',
    url: 'https://www.rwbaird.com/institutional/equity-research/',
    aliases: ['Baird', 'Robert W. Baird', 'RW Baird'],
  },
  {
    canonicalName: 'Stifel',
    tier: 'research',
    url: 'https://www.stifel.com/institutional/equity-research',
    aliases: ['Stifel', 'Stifel Nicolaus'],
  },
  {
    canonicalName: 'Oppenheimer',
    tier: 'research',
    url: 'https://www.oppenheimer.com/institutional/equities/research.aspx',
    aliases: ['Oppenheimer', 'Oppenheimer & Co'],
  },
  {
    canonicalName: 'Raymond James',
    tier: 'research',
    url: 'https://www.raymondjames.com/corporations-and-institutions/equity-capital-markets/equity-research',
    aliases: ['Raymond James'],
  },
  {
    canonicalName: 'Needham & Company',
    tier: 'research',
    url: 'https://www.needhamco.com/research/',
    aliases: ['Needham', 'Needham & Company', 'Needham & Co'],
  },
  {
    canonicalName: 'Truist Securities',
    tier: 'research',
    url: 'https://www.truistsecurities.com/',
    aliases: ['Truist Securities', 'Truist Financial', 'Truist', 'SunTrust Robinson Humphrey'],
  },
  {
    canonicalName: 'DA Davidson',
    tier: 'research',
    url: 'https://dadavidson.com/Institutional/Equity-Research',
    aliases: ['DA Davidson', 'D.A. Davidson'],
  },
  {
    canonicalName: 'Guggenheim',
    tier: 'research',
    url: 'https://www.guggenheimpartners.com/services/securities',
    aliases: ['Guggenheim', 'Guggenheim Securities'],
  },
  {
    canonicalName: 'Wolfe Research',
    tier: 'research',
    url: 'https://www.wolferesearch.com/',
    aliases: ['Wolfe Research'],
  },
  {
    canonicalName: 'MoffettNathanson',
    tier: 'research',
    url: 'https://www.moffettnathanson.com/',
    aliases: ['MoffettNathanson'],
  },
  {
    canonicalName: 'Argus Research',
    tier: 'research',
    url: 'https://www.argusresearch.com/',
    aliases: ['Argus Research', 'Argus'],
  },
  {
    canonicalName: 'CFRA Research',
    tier: 'research',
    url: 'https://www.cfraresearch.com/',
    aliases: ['CFRA', 'CFRA Research'],
  },
  {
    canonicalName: 'Morningstar',
    tier: 'research',
    url: 'https://www.morningstar.com/',
    aliases: ['Morningstar'],
  },
  {
    canonicalName: 'Trading Central',
    tier: 'research',
    url: 'https://www.tradingcentral.com/',
    aliases: ['Trading Central'],
  },
  {
    canonicalName: 'Craig-Hallum',
    tier: 'research',
    url: 'https://www.craig-hallum.com/',
    aliases: ['Craig-Hallum', 'Craig Hallum'],
  },
  {
    canonicalName: 'B. Riley Securities',
    tier: 'research',
    url: 'https://brileyfin.com/capabilities/securities',
    aliases: ['B. Riley Securities', 'B. Riley', 'B. Riley FBR'],
  },
];

function normalizeFirmKey(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[.,&'’\-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const FIRM_LOOKUP = new Map<string, AnalystFirmInfo>();
for (const info of ANALYST_FIRM_DIRECTORY) {
  FIRM_LOOKUP.set(normalizeFirmKey(info.canonicalName), info);
  for (const alias of info.aliases) {
    FIRM_LOOKUP.set(normalizeFirmKey(alias), info);
  }
}

export function lookupAnalystFirm(rawFirm: string | null | undefined): AnalystFirmInfo | null {
  if (!rawFirm) return null;
  const key = normalizeFirmKey(rawFirm);
  if (!key) return null;
  const exact = FIRM_LOOKUP.get(key);
  if (exact) return exact;
  // Soft prefix fallback for suffixes like "Inc", "LLC", "Group"
  const stripped = key.replace(/\b(inc|llc|ltd|group|securities|capital|markets|research|co)\b/g, '').replace(/\s+/g, ' ').trim();
  if (stripped && FIRM_LOOKUP.has(stripped)) return FIRM_LOOKUP.get(stripped)!;
  return null;
}

// Curated notable Wall Street analysts (names, firms, sectors, and TipRanks profile links only —
// no past stock picks or hardcoded return stats).
export const NOTABLE_ANALYSTS: NotableAnalyst[] = [
  {
    name: 'Samik Chatterjee',
    firmCanonical: 'J.P. Morgan',
    sector: 'Technology',
    sectorTags: ['technology', 'communication services'],
    tipRanksUrl: 'https://www.tipranks.com/experts/analysts/samik-chatterjee',
    firmUrl: 'https://www.jpmorgan.com/insights/global-research',
  },
  {
    name: 'Justin Jenkins',
    firmCanonical: 'Raymond James',
    sector: 'Energy',
    sectorTags: ['energy'],
    tipRanksUrl: 'https://www.tipranks.com/experts/analysts/justin-jenkins',
    firmUrl: 'https://www.raymondjames.com/corporations-and-institutions/equity-capital-markets/equity-research',
  },
  {
    name: 'Aaron Rakers',
    firmCanonical: 'Wells Fargo',
    sector: 'Technology',
    sectorTags: ['technology', 'communication services'],
    tipRanksUrl: 'https://www.tipranks.com/experts/analysts/aaron-rakers',
    firmUrl: 'https://www.wellsfargo.com/cib/insights/',
  },
  {
    name: 'Harsh Kumar',
    firmCanonical: 'BMO Capital Markets',
    sector: 'Technology',
    sectorTags: ['technology', 'communication services'],
    tipRanksUrl: 'https://www.tipranks.com/experts/analysts/harsh-kumar',
    firmUrl: 'https://capitalmarkets.bmo.com/en/insights/',
  },
  {
    name: 'Amit Daryanani',
    firmCanonical: 'Evercore ISI',
    sector: 'Technology',
    sectorTags: ['technology', 'communication services'],
    tipRanksUrl: 'https://www.tipranks.com/experts/analysts/amit-daryanani',
    firmUrl: 'https://www.evercore.com/capabilities/equities/',
  },
  {
    name: 'Timothy Arcuri',
    firmCanonical: 'UBS',
    sector: 'Technology',
    sectorTags: ['technology', 'communication services'],
    tipRanksUrl: 'https://www.tipranks.com/experts/analysts/timothy-arcuri',
    firmUrl: 'https://www.ubs.com/global/en/investment-bank/research.html',
  },
  {
    name: 'Shrenik Kothari',
    firmCanonical: 'Baird',
    sector: 'Tech / Cybersecurity',
    sectorTags: ['technology', 'communication services'],
    tipRanksUrl: 'https://www.tipranks.com/experts/analysts/shrenik-kothari',
    firmUrl: 'https://www.rwbaird.com/institutional/equity-research/',
  },
  {
    name: 'Asiya Merchant',
    firmCanonical: 'Citigroup',
    sector: 'Technology',
    sectorTags: ['technology', 'communication services'],
    tipRanksUrl: 'https://www.tipranks.com/experts/analysts/asiya-merchant',
    firmUrl: 'https://www.citigroup.com/global/insights',
  },
  {
    name: 'William Stein',
    firmCanonical: 'Truist Securities',
    sector: 'Technology',
    sectorTags: ['technology', 'communication services'],
    tipRanksUrl: 'https://www.tipranks.com/experts/analysts/william-stein',
    firmUrl: 'https://www.truistsecurities.com/',
  },
  {
    name: 'Richard Shannon',
    firmCanonical: 'Craig-Hallum',
    sector: 'Technology',
    sectorTags: ['technology', 'communication services'],
    tipRanksUrl: 'https://www.tipranks.com/experts/analysts/richard-shannon',
    firmUrl: 'https://www.craig-hallum.com/',
  },
];

export function analystMatchesSector(analyst: NotableAnalyst, stockSector: string | null | undefined): boolean {
  if (!stockSector) return false;
  const s = stockSector.toLowerCase();
  return analyst.sectorTags.some((tag) => s.includes(tag) || tag.includes(s));
}

/**
 * Returns a notable sector analyst at the given canonical firm ONLY when both
 * the firm AND (when known) the stock sector match. Always display as a firm
 * sector lead, never claiming that individual authored a specific Yahoo row.
 */
export function findNotableAnalystForFirm(
  canonicalFirmName: string,
  stockSector: string | null | undefined,
): NotableAnalyst | null {
  if (!canonicalFirmName) return null;
  const matches = NOTABLE_ANALYSTS.filter((a) => a.firmCanonical === canonicalFirmName);
  if (!matches.length) return null;
  if (!stockSector) return null;
  return matches.find((a) => analystMatchesSector(a, stockSector)) ?? null;
}

export function normalizeAnalystSentiment(rawGrade: string | null | undefined): AnalystSentiment {
  const g = String(rawGrade || '').trim().toLowerCase();
  if (!g) return 'unknown';
  if (
    /\b(strong\s*buy|outperform|overweight|buy|positive|accumulate|market\s*outperform|sector\s*outperform|top\s*pick|long[\s-]*term\s*buy|add)\b/.test(g)
  ) {
    return 'buy';
  }
  if (
    /\b(strong\s*sell|underperform|underweight|sell|negative|reduce|market\s*underperform|sector\s*underperform)\b/.test(g)
  ) {
    return 'sell';
  }
  if (
    /\b(hold|neutral|equal[\s-]*weight|in[\s-]*line|market\s*perform|sector\s*perform|peer\s*perform|perform|mixed)\b/.test(g)
  ) {
    return 'hold';
  }
  return 'unknown';
}

export function getAnalystPlatformLinks(
  rawSymbol: string,
  instrumentType?: string | null,
): AnalystPlatformLink[] {
  const sym = rawSymbol.trim().toUpperCase();
  if (!sym) return [];
  const inst = (instrumentType || '').toUpperCase();
  if (inst && inst !== 'EQUITY' && inst !== 'ETF' && inst !== 'MUTUALFUND') return [];

  const enc = encodeURIComponent(sym);
  const lower = encodeURIComponent(sym.toLowerCase());
  const tvSym = encodeURIComponent(sym.replace(/\./g, '-'));
  const isUsSimple = !sym.includes('.') && !sym.startsWith('^') && !sym.includes('=') && !sym.includes('-');

  const all: AnalystPlatformLink[] = [
    {
      name: 'Yahoo Analysis',
      description: 'Consensus, EPS & actions',
      url: `https://finance.yahoo.com/quote/${enc}/analysis/`,
      global: true,
    },
    {
      name: 'TradingView',
      description: 'Forecast gauge & targets',
      url: `https://www.tradingview.com/symbols/${tvSym}/forecast/`,
      global: true,
    },
    {
      name: 'TipRanks',
      description: 'Named analysts & ranks',
      url: `https://www.tipranks.com/stocks/${lower}/forecast`,
      global: false,
    },
    {
      name: 'Stock Analysis',
      description: 'Ratings & target table',
      url: `https://stockanalysis.com/stocks/${lower}/forecast/`,
      global: false,
    },
    {
      name: 'Seeking Alpha',
      description: 'Wall St vs Quant ratings',
      url: `https://seekingalpha.com/symbol/${enc}/ratings/sell-side-ratings`,
      global: false,
    },
    {
      name: 'MarketWatch',
      description: 'Analyst estimates',
      url: `https://www.marketwatch.com/investing/stock/${lower}/analystestimates`,
      global: false,
    },
    {
      name: 'Zacks',
      description: 'Zacks Rank (#1–#5)',
      url: `https://www.zacks.com/stock/quote/${enc}`,
      global: false,
    },
    {
      name: 'Finviz',
      description: 'Score, target & actions',
      url: `https://finviz.com/quote.ashx?t=${enc}`,
      global: false,
    },
    {
      name: 'WSJ',
      description: 'Broker ratings & targets',
      url: `https://www.wsj.com/market-data/quotes/${enc}/research-ratings`,
      global: false,
    },
  ];

  return isUsSimple ? all : all.filter((p) => p.global);
}
