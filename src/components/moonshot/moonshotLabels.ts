import type { ScorePart } from '../../data/moonshotSchemas'

export const scorePartLabels: Readonly<Record<ScorePart, string>> = {
  product: 'Product',
  adoption: 'Usage',
  team: 'Team',
  tokenomics: 'Token supply',
  upside: 'Room to grow',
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
      ? { notation: 'compact' as const, maximumFractionDigits: 1 }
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
