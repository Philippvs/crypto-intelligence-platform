import { comparableAddress } from '../defillama/address'
import type { FeeTotal } from '../defillama/growth'
import type { DataCheck, DataWarning, MoonshotCoin, ScoreCriterion } from './model'
import { SCORE_PARTS } from './model'
import { DEFAULT_SEGMENT } from './segments'

/** Smaller amounts are not worth a warning. */
const MIN_FEES_USD = 10_000
const MAX_FEES_FACTOR = 2
const MIN_SCORE_JUMP = 20
/** The next refresh has nothing to compare with, but a person has to see a jump. */
const JUMP_VISIBLE_MS = 3 * 24 * 60 * 60 * 1000
/** Lists of sources are shared for some minutes, so their date can be a little older. */
const MAX_AGE_MS = 60 * 60 * 1000
const MIN_COINS_OF_SOURCE = 5
const MAX_SILENT_SHARE = 0.5
const SOURCES = { security: 'GoPlus', usage: 'DefiLlama', trading: 'GeckoTerminal' } as const

const usd = (value: number): string => `${Math.round(value).toLocaleString('en-US')} USD`

type Found = Omit<DataWarning, 'firstSeenAt'>

function feeWarning(coin: MoonshotCoin, totals: readonly FeeTotal[]): Found[] {
  const addresses = [coin, ...(coin.otherAddresses ?? [])].map(({ contractAddress }) =>
    comparableAddress(contractAddress),
  )
  const same = (a: string | null, b: string): boolean => a?.toLowerCase() === b.toLowerCase()
  const total =
    totals.find(
      ({ contractAddress }) =>
        contractAddress !== null && addresses.includes(comparableAddress(contractAddress)),
    ) ?? totals.find(({ name, symbol }) => same(name, coin.name) && same(symbol, coin.symbol))
  if (total === undefined || total.fees30dUsd < MIN_FEES_USD) return []
  const base = { coinId: coin.id, coinName: coin.name }
  const fees = coin.figures.usage?.fees30dUsd ?? null
  if (fees === null) {
    return [
      {
        ...base,
        code: 'USAGE_NOT_FOUND',
        detail: `DefiLlama shows ${usd(total.fees30dUsd)} fees in 30 days on ${total.url}, but the coin has none. Its address there (${total.contractAddress === null ? 'unknown' : `${total.chain ?? 'unknown chain'}:${total.contractAddress}`}) may be missing in otherAddresses.`,
      },
    ]
  }
  const factor = Math.max(fees, total.fees30dUsd) / Math.max(1, Math.min(fees, total.fees30dUsd))
  if (factor <= MAX_FEES_FACTOR) return []
  return [
    {
      ...base,
      code: 'FEES_DIFFER',
      detail: `The coin has ${usd(fees)} fees in 30 days, the list of DefiLlama ${usd(total.fees30dUsd)}. See ${total.url}.`,
    },
  ]
}

function criteriaOf({ score }: MoonshotCoin): ScoreCriterion[] {
  return SCORE_PARTS.flatMap((part) => score.parts[part].criteria)
}

function jumpWarning(before: MoonshotCoin | undefined, after: MoonshotCoin): Found[] {
  const from = before?.score.total ?? null
  const to = after.score.total
  if (before === undefined || before.score.formula !== after.score.formula) return []
  // Another group has another scale, so the points are meant to change.
  if ((before.segment ?? DEFAULT_SEGMENT) !== (after.segment ?? DEFAULT_SEGMENT)) return []
  if (from === null || to === null || Math.abs(to - from) < MIN_SCORE_JUMP) return []
  const old = new Map(criteriaOf(before).map((criterion) => [criterion.id, criterion]))
  const [largest] = criteriaOf(after)
    .map((criterion) => ({ criterion, last: old.get(criterion.id) }))
    .sort(
      (a, b) =>
        Math.abs(b.criterion.points - (b.last?.points ?? 0)) -
        Math.abs(a.criterion.points - (a.last?.points ?? 0)),
    )
  const show = (value: number | null | undefined): string =>
    value === null || value === undefined ? 'no data' : value.toLocaleString('en-US')
  const reason =
    largest === undefined
      ? ''
      : ` Largest change: ${largest.criterion.id} from ${show(largest.last?.value)} to ${show(largest.criterion.value)}.`
  return [
    {
      code: 'SCORE_JUMP',
      coinId: after.id,
      coinName: after.name,
      detail: `The score went from ${from} to ${to} between two refreshes.${reason}`,
    },
  ]
}

/** Figures keep their old date when a source fails or does not know the coin any more. */
function silentSources(coins: readonly MoonshotCoin[], startedAt: Date): Found[] {
  return (['security', 'usage', 'trading'] as const).flatMap((key) => {
    const dates = coins.flatMap(({ figures }) => figures[key]?.asOf ?? [])
    const old = dates.filter((asOf) => startedAt.getTime() - Date.parse(asOf) > MAX_AGE_MS)
    return dates.length < MIN_COINS_OF_SOURCE || old.length < dates.length * MAX_SILENT_SHARE
      ? []
      : [
          {
            code: 'SOURCE_SILENT' as const,
            coinId: null,
            coinName: null,
            detail: `${SOURCES[key]} sent no new figures for ${old.length} of ${dates.length} coins.`,
          },
        ]
  })
}

/** Looks for contradictions that no single figure shows. Runs after every refresh. */
export function findWarnings(input: {
  before: readonly MoonshotCoin[]
  after: readonly MoonshotCoin[]
  failedIds: readonly string[]
  /** Null when the list could not be loaded. */
  feeTotals: readonly FeeTotal[] | null
  previous: DataCheck | null
  startedAt: Date
  now: Date
}): DataWarning[] {
  const { before, after, failedIds, feeTotals, previous, startedAt, now } = input
  const old = new Map(before.map((coin) => [coin.id, coin]))
  const found: Found[] = [
    ...silentSources(after, startedAt),
    ...(feeTotals === null
      ? [
          {
            code: 'CHECK_INCOMPLETE' as const,
            coinId: null,
            coinName: null,
            detail: 'The fees could not be compared, because the list of DefiLlama did not load.',
          },
        ]
      : []),
    ...failedIds.map((coinId) => ({
      code: 'REFRESH_FAILED' as const,
      coinId,
      coinName: old.get(coinId)?.name ?? null,
      detail: 'The last refresh of this coin failed, so its figures are old.',
    })),
    ...after.flatMap((coin) => [
      ...feeWarning(coin, feeTotals ?? []),
      ...jumpWarning(old.get(coin.id), coin),
    ]),
  ]
  const keyOf = ({ code, coinId }: Found): string => `${code}|${coinId}`
  const known = new Map((previous?.warnings ?? []).map((warning) => [keyOf(warning), warning]))
  const current = found.map((warning) => ({
    ...warning,
    firstSeenAt:
      // Every jump is a new event; the others go on until they are solved.
      (warning.code === 'SCORE_JUMP' ? undefined : known.get(keyOf(warning))?.firstSeenAt) ??
      now.toISOString(),
  }))
  const keys = new Set(found.map(keyOf))
  const recentJumps = [...known.values()].filter(
    (warning) =>
      warning.code === 'SCORE_JUMP' &&
      !keys.has(keyOf(warning)) &&
      after.some(({ id }) => id === warning.coinId) &&
      now.getTime() - Date.parse(warning.firstSeenAt) < JUMP_VISIBLE_MS,
  )
  return [...current, ...recentJumps]
}
