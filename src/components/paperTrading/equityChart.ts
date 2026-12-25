import type { PaperSnapshot } from '../../data/paperTradingSchemas'

const DAY_MS = 24 * 60 * 60 * 1000

export type EquityChart = {
  /** SVG points in a 100 x 100 box; x follows real time. */
  points: string
  /** Height of the starting capital in the same box, from the top. */
  startY: number
  high: number
  low: number
  from: string
  to: string
}

/** Null when the range holds fewer than two different points in time. */
export function buildEquityChart(
  snapshots: readonly Pick<PaperSnapshot, 'timestamp' | 'portfolioValue'>[],
  initialCapital: number,
  rangeDays: number | null,
): EquityChart | null {
  const all = snapshots
    .map((row) => ({
      at: Date.parse(row.timestamp),
      iso: row.timestamp,
      value: Number(row.portfolioValue),
    }))
    .filter((row) => Number.isFinite(row.at) && Number.isFinite(row.value))
    .sort((a, b) => a.at - b.at)
  const latest = all[all.length - 1]
  if (latest === undefined) return null

  const rows = rangeDays === null ? all : all.filter((r) => r.at >= latest.at - rangeDays * DAY_MS)
  const first = rows[0]
  if (first === undefined || first.at === latest.at) return null

  const values = rows.map((row) => row.value)
  const high = Math.max(...values, initialCapital)
  const low = Math.min(...values, initialCapital)
  const yOf = (value: number): number => (high === low ? 50 : ((high - value) / (high - low)) * 100)
  const xOf = (at: number): number => ((at - first.at) / (latest.at - first.at)) * 100

  return {
    points: rows.map((row) => `${xOf(row.at).toFixed(2)},${yOf(row.value).toFixed(2)}`).join(' '),
    startY: yOf(initialCapital),
    high,
    low,
    from: first.iso,
    to: latest.iso,
  }
}
