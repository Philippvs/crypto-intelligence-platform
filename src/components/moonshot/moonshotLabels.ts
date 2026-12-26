import type { Exclusion, ScoreCriterion, ScorePart } from '../../data/moonshotSchemas'

export const scorePartLabels: Readonly<Record<ScorePart, string>> = {
  usage: 'Usage',
  upside: 'Room to grow',
  tokens: 'Token owners',
  development: 'Development',
  trading: 'Trading',
}

export const exclusionLabels: Readonly<Record<Exclusion, string>> = {
  CRITICAL_SECURITY: 'The security check has a critical finding.',
  LOW_LIQUIDITY: 'Less than $50,000 liquidity.',
  HIGH_SELL_TAX: 'More than 10% tax on selling.',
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
  revenue: { label: 'Revenue in 30 days', format: formatUsd },
  tvl: { label: 'Money deposited', format: formatUsd },
  users: { label: 'Active users in 30 days', format: formatCount },
  feesTrend: { label: 'Fees, last week against the month', format: formatPercent },
  feeMultiple: {
    label: 'Market cap compared with yearly fees',
    format: (value) =>
      value === null
        ? NO_DATA
        : `${value.toLocaleString('en-US', { maximumFractionDigits: 1 })} times`,
  },
  size: { label: 'Market cap', format: formatUsd },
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

export function describeCriterion({ id, value }: ScoreCriterion): { label: string; value: string } {
  const { label, format } = criteria[id]
  return { label, value: format(value) }
}
