import type {
  CapReason,
  CoinSegment,
  Exclusion,
  OpenPoint,
  RejectCode,
  ScoreCriterion,
  ScorePart,
} from '../../data/moonshotSchemas'

export const scorePartLabels: Readonly<Record<ScorePart, string>> = {
  usage: 'Usage',
  upside: 'Room to grow',
  tokens: 'Token owners',
  development: 'Development',
  trading: 'Trading',
}

export const segmentLabels: Readonly<Record<CoinSegment, string>> = {
  SMALL_CAP: 'Small caps',
  MID_CAP: 'Mid caps',
}
export const segmentRanges: Readonly<Record<CoinSegment, string>> = {
  SMALL_CAP: 'New coins with a market cap below $100M. High risk of a total loss.',
  MID_CAP: 'New coins with a market cap from $100M to $1B. Larger projects with stricter rules.',
}

/** Limits of the server in functions/src/domain/moonshot/segments.ts; a test compares both. */
export const SEGMENT_MINIMUMS: Readonly<
  Record<CoinSegment, { liquidityUsd: number; feesUsd: number; tvlUsd: number; users: number }>
> = {
  SMALL_CAP: { liquidityUsd: 50_000, feesUsd: 10_000, tvlUsd: 100_000, users: 500 },
  MID_CAP: { liquidityUsd: 500_000, feesUsd: 100_000, tvlUsd: 5_000_000, users: 5000 },
}

export function describeExclusion(exclusion: Exclusion, segment: CoinSegment): string {
  switch (exclusion) {
    case 'CRITICAL_SECURITY':
      return 'The security check has a critical finding.'
    case 'LOW_LIQUIDITY':
      return `Less than $${formatCount(SEGMENT_MINIMUMS[segment].liquidityUsd)} liquidity.`
    case 'HIGH_SELL_TAX':
      return 'More than 10% tax on selling.'
  }
}

export const capReasonLabels: Readonly<Record<CapReason, string>> = {
  CONCENTRATED: 'The largest holders own more than 80%. A few sellers could crash the price.',
  USAGE_COLLAPSED: 'Fees fell by more than half.',
  NO_HOLDER_INCOME: 'DefiLlama counts no income for token holders, although users pay fees.',
}

export const openPointLabels: Readonly<Record<OpenPoint, string>> = {
  EXCLUDED: 'It gets no score at the moment, see below.',
  PRICE_CONFLICT: 'Two sources show very different prices.',
  MARKET_CAP_CONFLICT: 'Two sources show very different market caps.',
  NO_PRODUCT_PROOF: 'No page of a working product was found.',
  NO_USAGE_FIGURE: 'No usage figure was found.',
  LITTLE_USAGE: 'Hardly anybody uses it yet, going by fees, deposits and users.',
  TOO_NEW: 'Users have paid fees on less than 30 days so far.',
  USAGE_COLLAPSED: 'Fees fell by more than half, compared with the three months before.',
  CONCENTRATED: 'The largest holders own more than 80%, and nobody could say who they are.',
  HOLDER_CONFLICT: 'The figures about the holders contradict each other.',
  NO_SECURITY_CHECK: 'The security check has no result.',
  LITTLE_DATA: 'Less than 60% of the points could be checked.',
  NO_HOLDER_INCOME: 'Users pay fees, but DefiLlama counts nothing of it for token holders.',
  NO_HOLDER_FIGURE: 'Nobody could say yet whether token holders get a part of the fees.',
  LOW_SCORE: 'Less than 60 points.',
}

export const rejectCodeLabels: Readonly<Record<RejectCode, string>> = {
  CONFIRMED_SCAM: 'Confirmed scam',
  NO_PRODUCT: 'No product',
  NOT_TRADABLE: 'Not tradable',
  TOO_LARGE: 'Too large',
  TOO_SMALL: 'Too small',
  COPY_OR_WRAPPED: 'Copy or wrapped asset',
  USAGE_COLLAPSED: 'Usage collapsed',
  TOO_WEAK: 'Too weak',
}

const CHAIN_NAMES: Readonly<Record<string, string>> = {
  bsc: 'BNB Chain',
  robinhood: 'Robinhood Chain',
  zksync: 'zkSync',
  hyperevm: 'HyperEVM',
  ton: 'TON',
  near: 'NEAR',
}

export function chainLabel(chain: string): string {
  const name = chain.replace(/^other:/, '')
  return CHAIN_NAMES[name] ?? name.charAt(0).toUpperCase() + name.slice(1)
}

export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
}

const NO_DATA = 'No data'

export function formatUsd(value: number | null): string {
  if (value === null) return NO_DATA
  return value.toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
    ...(value >= 10_000
      ? // Without the minimum, some versions write $120.0K and others $120K.
        { notation: 'compact' as const, minimumFractionDigits: 0, maximumFractionDigits: 1 }
      : value >= 1 || value === 0
        ? { maximumFractionDigits: 2 }
        : { maximumSignificantDigits: 4 }),
  })
}

export function formatCount(value: number | null): string {
  return value === null ? NO_DATA : value.toLocaleString('en-US')
}

export function formatPercent(value: number | null): string {
  return value === null
    ? NO_DATA
    : `${value.toLocaleString('en-US', { maximumFractionDigits: 1 })}%`
}

/** Counted at most up to this number. */
const MAX_COUNTED = 100

function formatLimitedCount(value: number | null): string {
  return value !== null && value >= MAX_COUNTED ? `${MAX_COUNTED} or more` : formatCount(value)
}

const criteria: Readonly<
  Record<ScoreCriterion['id'], { label: string; format: (value: number | null) => string }>
> = {
  fees: { label: 'Fees in 30 days', format: formatUsd },
  holderIncome: {
    label: 'Yearly income of token holders, compared with the value of all tokens',
    format: formatPercent,
  },
  tvl: { label: 'Money deposited', format: formatUsd },
  users: { label: 'Active users in 30 days', format: formatCount },
  feesTrend: {
    label: 'Fees, last month or week against the 3 months before',
    format: (value) => `${value !== null && value > 0 ? '+' : ''}${formatPercent(value)}`,
  },
  feeMultiple: {
    label: 'Value of all tokens compared with yearly fees',
    format: (value) =>
      value === null
        ? NO_DATA
        : `${value.toLocaleString('en-US', { maximumFractionDigits: 1 })} times`,
  },
  size: { label: 'Value of all tokens', format: formatUsd },
  topHolders: { label: 'Largest holders, without locked tokens and pools', format: formatPercent },
  circulating: { label: 'Tokens already in circulation', format: formatPercent },
  creator: { label: 'Creator owns', format: formatPercent },
  commits: { label: 'Code changes in 90 days', format: formatLimitedCount },
  contributors: { label: 'Developers', format: formatLimitedCount },
  releaseAge: {
    label: 'Age of the latest release',
    format: (value) => (value === null ? NO_DATA : `${Math.round(value)} days`),
  },
  liquidityShare: { label: 'Liquidity compared with market cap', format: formatPercent },
  traders: { label: 'Traders in 24 hours', format: formatCount },
}

export function formatCriterion(id: ScoreCriterion['id'], value: number | null): string {
  return criteria[id].format(value)
}

export function describeCriterion({ id, value }: ScoreCriterion): { label: string; value: string } {
  return { label: criteria[id].label, value: formatCriterion(id, value) }
}
