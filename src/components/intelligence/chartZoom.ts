import type { Candle, ChartInterval, ChartZoom } from '../../data/marketSchemas'

/** Fewer candles than this carry no readable move. */
export const MIN_ZOOM_CANDLES = 5

const MAX_TIME_TICKS = 8
const HOUR_MS = 3_600_000
const DAY_MS = 24 * HOUR_MS
const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const

export type VisibleCandles = { candles: Candle[]; isZoomed: boolean }
export type TimeTick = { index: number; label: string }
export type SelectionSummary = { period: string; detail: string }

/** Last millisecond of a candle. The newest one is taken to be as long as the one before it. */
function candleEnd(candles: readonly Candle[], index: number): number {
  const candle = candles[index]!
  const next = candles[index + 1]
  if (next !== undefined) return next.openTime - 1
  const previous = candles[index - 1]
  const length = previous !== undefined ? candle.openTime - previous.openTime : 1
  return candle.openTime + length - 1
}

/** Candles that overlap the window, or all of them when too few do. */
export function selectVisibleCandles(
  candles: Candle[],
  zoom: ChartZoom | undefined,
): VisibleCandles {
  if (zoom === undefined) return { candles, isZoomed: false }
  const visible = candles.filter(
    (candle, index) => candle.openTime <= zoom.to && candleEnd(candles, index) >= zoom.from,
  )
  return visible.length >= MIN_ZOOM_CANDLES
    ? { candles: visible, isZoomed: true }
    : { candles, isZoomed: false }
}

/** Window for a selection in either direction, or `null` when it is too small. */
export function zoomForSelection(
  candles: readonly Candle[],
  anchorIndex: number,
  focusIndex: number,
): ChartZoom | null {
  const first = Math.min(anchorIndex, focusIndex)
  const last = Math.max(anchorIndex, focusIndex)
  if (last - first + 1 < MIN_ZOOM_CANDLES) return null
  return { from: candles[first]!.openTime, to: candleEnd(candles, last) }
}

export function formatPeriod(first: number, last: number, interval: ChartInterval): string {
  const start = new Date(first)
  const end = new Date(last)
  const sameYear = start.getUTCFullYear() === end.getUTCFullYear()

  if (interval === '1M') {
    const month = (date: Date): string =>
      `${MONTHS[date.getUTCMonth()]!} ${String(date.getUTCFullYear())}`
    return `${month(start)} – ${month(end)}`
  }

  const day = (date: Date, withYear: boolean): string =>
    `${dayLabel(date)}${withYear ? ` ${String(date.getUTCFullYear())}` : ''}`
  if (interval === '4h') {
    return `${day(start, !sameYear)}, ${timeLabel(start)} – ${day(end, true)}, ${timeLabel(end)} UTC`
  }
  return `${day(start, !sameYear)} – ${day(end, true)}`
}

export function summarizeSelection(
  candles: readonly Candle[],
  anchorIndex: number,
  focusIndex: number,
  interval: ChartInterval,
): SelectionSummary {
  const first = Math.min(anchorIndex, focusIndex)
  const last = Math.max(anchorIndex, focusIndex)
  const count = last - first + 1
  const start = candles[first]!
  const end = candles[last]!
  const change = ((end.close - start.open) / start.open) * 100
  return {
    period: formatPeriod(start.openTime, end.openTime, interval),
    detail:
      count < MIN_ZOOM_CANDLES
        ? `Select at least ${String(MIN_ZOOM_CANDLES)} candles`
        : `${String(count)} candles · ${change >= 0 ? '+' : ''}${change.toFixed(1)}%`,
  }
}

function dayLabel(date: Date): string {
  return `${String(date.getUTCDate())} ${MONTHS[date.getUTCMonth()]!}`
}

function timeLabel(date: Date): string {
  return date.toISOString().slice(11, 16)
}

type TickUnit = { bucket: (date: Date) => number; label: (date: Date) => string }

function fixedUnit(lengthMs: number): TickUnit {
  return {
    bucket: (date) => Math.floor(date.getTime() / lengthMs),
    label: (date) =>
      lengthMs < DAY_MS && date.getTime() % DAY_MS !== 0 ? timeLabel(date) : dayLabel(date),
  }
}

function monthUnit(months: number): TickUnit {
  return {
    bucket: (date) => Math.floor((date.getUTCFullYear() * 12 + date.getUTCMonth()) / months),
    label: (date) =>
      date.getUTCMonth() === 0 ? String(date.getUTCFullYear()) : MONTHS[date.getUTCMonth()]!,
  }
}

/** Finest first. */
const TICK_UNITS: readonly TickUnit[] = [
  fixedUnit(4 * HOUR_MS),
  fixedUnit(12 * HOUR_MS),
  fixedUnit(DAY_MS),
  fixedUnit(2 * DAY_MS),
  fixedUnit(4 * DAY_MS),
  fixedUnit(7 * DAY_MS),
  fixedUnit(14 * DAY_MS),
  monthUnit(1),
  monthUnit(3),
  monthUnit(6),
  monthUnit(12),
]

/** Labels the candles that start a new day, month, …, in the finest unit that is not crowded. */
export function buildTimeTicks(openTimes: readonly number[]): TimeTick[] {
  const dates = openTimes.map((openTime) => new Date(openTime))
  let ticks: TimeTick[] = []
  for (const unit of TICK_UNITS) {
    ticks = dates.flatMap((date, index) => {
      const previous = dates[index - 1]
      return previous !== undefined && unit.bucket(date) !== unit.bucket(previous)
        ? [{ index, label: unit.label(date) }]
        : []
    })
    if (ticks.length <= MAX_TIME_TICKS) break
  }
  return ticks
}
