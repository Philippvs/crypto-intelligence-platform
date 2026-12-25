import { classifyZoneHorizon, type AnalysisHorizonKind } from '../../data/analysisSchemas'
import type { Candle, ChartZoom, MarketOverview } from '../../data/marketSchemas'
import { buildTimeTicks, selectVisibleCandles } from './chartZoom'
import { spreadLabels } from './spreadLabels'
import type { LabeledLevel } from './tradeLevels'

export type ChartPoint = {
  x: number
  open: number
  high: number
  low: number
  close: number
  volume: number
  openTime: number
}

export type FocusZone = {
  id: string
  role: 'support' | 'resistance'
  label: string
  low: number
  high: number
  yTop: number
  yBottom: number
  labelY: number
  timeframe?: string
  distancePct: number
  horizonBucket: 'short_term' | 'long_term' | 'unspecified'
}

/** `y` is the true price; `labelY` may differ so labels do not overlap. */
export type TradeLine = LabeledLevel & { y: number; labelY: number }

export type ChartLayout = {
  width: number
  height: number
  padLeft: number
  padRight: number
  padTop: number
  volumeTop: number
  plotHeight: number
  volumeHeight: number
  candleWidth: number
  yMin: number
  yMax: number
  volumeMax: number
  points: ChartPoint[]
  spotY: number
  focusZones: FocusZone[]
  tradeLines: TradeLine[]
  yTicks: Array<{ price: number; y: number; isLabelShown: boolean }>
  timeTicks: Array<{ x: number; label: string }>
  /** Visible candles, one per point. */
  candles: Candle[]
  /** Horizontal space per candle. */
  slot: number
  isZoomed: boolean
  spotInView: boolean
}

const LABEL_GAP = 16
const LABEL_CHAR_WIDTH = 6.6

/** Which zone timeframes to draw on the chart. */
export type ZoneHorizonFilter = AnalysisHorizonKind | 'all'

export function formatZoneRange(low: number, high: number): string {
  const fmt = (n: number) => {
    if (n >= 1000) return n.toFixed(0)
    if (n >= 1) return n.toFixed(3).replace(/0+$/, '').replace(/\.$/, '')
    return n.toFixed(4).replace(/0+$/, '').replace(/\.$/, '')
  }
  if (Math.abs(high - low) < 1e-9) return fmt(low)
  return `${fmt(low)}–${fmt(high)}`
}

export function defaultZoneHorizonFilter(
  horizonKind: AnalysisHorizonKind | undefined,
): ZoneHorizonFilter {
  if (horizonKind === 'short_term' || horizonKind === 'long_term') return horizonKind
  return 'all'
}

type ZoneRow = MarketOverview['zones'][number]

function isSupport(kind: string): boolean {
  return kind.toLowerCase().includes('support')
}

function isResistance(kind: string): boolean {
  return kind.toLowerCase().includes('resistance') || kind.toLowerCase().includes('target')
}

function zoneBucket(row: ZoneRow): FocusZone['horizonBucket'] {
  return classifyZoneHorizon(row.zone) ?? 'unspecified'
}

function zoneMatchesFilter(row: ZoneRow, filter: ZoneHorizonFilter): boolean {
  if (filter === 'all') return true
  const bucket = zoneBucket(row)
  // Grok often leaves structural levels as "not specified" — keep them on the long map.
  if (bucket === 'unspecified') return filter === 'long_term'
  return bucket === filter
}

function pickNearest(rows: ZoneRow[], role: 'support' | 'resistance'): ZoneRow | null {
  const matches = rows.filter((row) =>
    role === 'support' ? isSupport(row.zone.kind) : isResistance(row.zone.kind),
  )
  if (matches.length === 0) return null
  return matches.reduce((best, row) =>
    Math.abs(row.distancePct) < Math.abs(best.distancePct) ? row : best,
  )
}

/** Long-term downside/upside map: nearest R + nearest S + deeper supports below spot. */
function selectLongTermMap(rows: ZoneRow[], spot: number): ZoneRow[] {
  const selected: ZoneRow[] = []
  const seen = new Set<string>()
  const push = (row: ZoneRow | null): void => {
    if (row === null || seen.has(row.zone.id)) return
    seen.add(row.zone.id)
    selected.push(row)
  }

  push(pickNearest(rows, 'resistance'))
  push(pickNearest(rows, 'support'))

  const deeperSupports = rows
    .filter((row) => isSupport(row.zone.kind) && row.zone.high < spot * 0.98)
    .sort((a, b) => b.zone.high - a.zone.high)

  for (const row of deeperSupports) {
    if (selected.length >= 6) break
    push(row)
  }

  const farResistance = rows
    .filter((row) => isResistance(row.zone.kind) && row.zone.low > spot * 1.2)
    .sort((a, b) => a.zone.low - b.zone.low)
  if (farResistance[0] !== undefined) push(farResistance[0])

  return selected
}

/**
 * Chart zones for the active horizon filter.
 * Short: nearest S/R only.
 * Long: nearest S/R plus deeper downside supports (and one far target if any).
 * All: short nearest pair + long map.
 */
export function selectFocusZones(
  overview: MarketOverview,
  filter: ZoneHorizonFilter = 'all',
): ZoneRow[] {
  const matching = overview.zones.filter((row) => zoneMatchesFilter(row, filter))
  const pool = matching.length > 0 ? matching : overview.zones
  const spot = overview.spot.price

  if (filter === 'short_term') {
    return [pickNearest(pool, 'resistance'), pickNearest(pool, 'support')].filter(
      (row): row is ZoneRow => row !== null,
    )
  }

  if (filter === 'long_term') {
    return selectLongTermMap(pool, spot)
  }

  const shortPool = overview.zones.filter((row) => zoneBucket(row) === 'short_term')
  const longPool = overview.zones.filter((row) => {
    const bucket = zoneBucket(row)
    return bucket === 'long_term' || bucket === 'unspecified'
  })
  const selected: ZoneRow[] = []
  const seen = new Set<string>()
  const push = (row: ZoneRow | null): void => {
    if (row === null || seen.has(row.zone.id)) return
    seen.add(row.zone.id)
    selected.push(row)
  }

  if (shortPool.length > 0) {
    push(pickNearest(shortPool, 'resistance'))
    push(pickNearest(shortPool, 'support'))
  }
  if (longPool.length > 0) {
    for (const row of selectLongTermMap(longPool, spot)) push(row)
  }
  if (selected.length === 0) {
    for (const row of selectLongTermMap(pool, spot)) push(row)
  }
  return selected
}

export function computeYDomain(
  candles: MarketOverview['series']['candles'],
  spot: number,
  focusRows: ZoneRow[],
): { yMin: number; yMax: number } {
  const lows = candles.map((c) => c.low)
  const highs = candles.map((c) => c.high)
  const candleMin = lows.length > 0 ? Math.min(...lows) : spot
  const candleMax = highs.length > 0 ? Math.max(...highs) : spot
  const pad = Math.max((candleMax - candleMin) * 0.12, spot * 0.02)
  let yMin = Math.min(candleMin, spot) - pad
  let yMax = Math.max(candleMax, spot) + pad

  for (const row of focusRows) {
    // Ignore absurdly far targets when expanding the domain (keep them clipped).
    if (row.zone.low > spot * 2.2) continue
    if (row.zone.high < spot * 0.25) continue
    yMin = Math.min(yMin, row.zone.low)
    yMax = Math.max(yMax, row.zone.high)
  }

  const hardMax = spot * 2.2
  const hardMin = spot * 0.25
  yMax = Math.min(yMax, hardMax)
  yMin = Math.max(yMin, hardMin)

  if (!(yMax > yMin)) {
    yMin = spot * 0.95
    yMax = spot * 1.05
  }
  return { yMin, yMax }
}

/** Scale for a zoomed chart: only the visible candles count, however far spot is. */
function computeZoomedYDomain(candles: Candle[]): { yMin: number; yMax: number } {
  const low = Math.min(...candles.map((candle) => candle.low))
  const high = Math.max(...candles.map((candle) => candle.high))
  const pad = high > low ? (high - low) * 0.08 : high * 0.01
  return { yMin: low - pad, yMax: high + pad }
}

/** Widens the scale just enough that every level sits inside the plot. */
function includePrices(
  { yMin, yMax }: { yMin: number; yMax: number },
  prices: readonly number[],
): { yMin: number; yMax: number } {
  const low = Math.min(yMin, ...prices)
  const high = Math.max(yMax, ...prices)
  const pad = (high - low) * 0.04
  return { yMin: low < yMin ? low - pad : yMin, yMax: high > yMax ? high + pad : yMax }
}

/** Space right of the plot for the longest label. */
function labelColumnWidth(labels: readonly string[]): number {
  const longest = Math.max(0, ...labels.map((label) => label.length))
  return Math.min(Math.max(longest * LABEL_CHAR_WIDTH + 24, 108), 230)
}

function niceTicks(min: number, max: number, count: number): number[] {
  if (!(max > min) || count < 2) return [min, max]
  const step = (max - min) / (count - 1)
  return Array.from({ length: count }, (_, i) => min + step * i)
}

export function buildChartLayout(
  overview: MarketOverview,
  width: number,
  height: number,
  zoneFilter: ZoneHorizonFilter = 'all',
  zoom?: ChartZoom,
  levels: readonly LabeledLevel[] = [],
): ChartLayout {
  const padLeft = 8
  const padTop = 12
  const volumeHeight = Math.max(Math.floor(height * 0.16), 36)
  const gap = 10
  const timeAxisHeight = 24
  const plotHeight = Math.max(height - padTop - volumeHeight - gap - timeAxisHeight, 1)
  const volumeTop = padTop + plotHeight + gap

  const spot = overview.spot.price
  const { candles, isZoomed } = selectVisibleCandles(overview.series.candles, zoom)
  const allFocusRows = selectFocusZones(overview, zoneFilter)
  const { yMin, yMax } = includePrices(
    isZoomed ? computeZoomedYDomain(candles) : computeYDomain(candles, spot, allFocusRows),
    levels.map((level) => level.price),
  )
  const focusRows = isZoomed
    ? allFocusRows.filter((row) => row.zone.high >= yMin && row.zone.low <= yMax)
    : allFocusRows
  const ySpan = yMax - yMin
  const volumeMax = Math.max(...candles.map((c) => c.volume), 1)
  const toY = (price: number): number => padTop + ((yMax - price) / ySpan) * plotHeight

  const unplacedZones = focusRows.map((row) => {
    const role: FocusZone['role'] = isSupport(row.zone.kind) ? 'support' : 'resistance'
    const rawTop = toY(row.zone.high)
    const rawBottom = toY(row.zone.low)
    const yTop = Math.min(Math.max(Math.min(rawTop, rawBottom), padTop), padTop + plotHeight)
    const yBottom = Math.min(Math.max(Math.max(rawTop, rawBottom), padTop), padTop + plotHeight)
    const rangeLabel = formatZoneRange(row.zone.low, row.zone.high)
    const bucket = zoneBucket(row)
    const tf =
      row.zone.timeframe !== undefined &&
      row.zone.timeframe.length > 0 &&
      !/^not\s*specified$/i.test(row.zone.timeframe)
        ? row.zone.timeframe
        : undefined
    const clipped = !isZoomed && (rawTop < padTop || rawBottom > padTop + plotHeight)
    return {
      id: `${row.zone.id}-${bucket}`,
      role,
      label:
        tf !== undefined
          ? `${rangeLabel} · ${tf}${clipped ? ' · off' : ''}`
          : `${rangeLabel}${clipped ? ' · off' : ''}`,
      low: row.zone.low,
      high: row.zone.high,
      yTop,
      yBottom: Math.max(yBottom, yTop + 6),
      timeframe: tf,
      distancePct: row.distancePct,
      horizonBucket: bucket,
    }
  })

  const padRight = labelColumnWidth([
    ...unplacedZones.map((zone) => `S ${zone.label}`),
    ...levels.map((level) => level.label),
  ])
  const plotWidth = Math.max(width - padLeft - padRight, 1)
  const slot = candles.length > 0 ? plotWidth / candles.length : plotWidth
  const candleWidth = Math.max(Math.min(slot * 0.7, isZoomed ? 28 : 9), 2)

  const toX = (index: number): number => padLeft + slot * index + slot / 2

  const points: ChartPoint[] = candles.map((candle, index) => ({
    x: toX(index),
    open: candle.open,
    high: candle.high,
    low: candle.low,
    close: candle.close,
    volume: candle.volume,
    openTime: candle.openTime,
  }))

  const labelYs = spreadLabels(
    [
      ...unplacedZones.map((zone) => (zone.yTop + zone.yBottom) / 2),
      ...levels.map((level) => toY(level.price)),
    ],
    LABEL_GAP,
    padTop,
    volumeTop + volumeHeight,
  )
  const focusZones: FocusZone[] = unplacedZones.map((zone, index) => ({
    ...zone,
    labelY: labelYs[index]!,
  }))
  const tradeLines: TradeLine[] = levels.map((level, index) => ({
    ...level,
    y: toY(level.price),
    labelY: labelYs[unplacedZones.length + index]!,
  }))

  return {
    width,
    height,
    padLeft,
    padRight,
    padTop,
    volumeTop,
    plotHeight,
    volumeHeight,
    candleWidth,
    yMin,
    yMax,
    volumeMax,
    points,
    spotY: toY(spot),
    spotInView: spot >= yMin && spot <= yMax,
    focusZones,
    tradeLines,
    yTicks: niceTicks(yMin, yMax, 4).map((price) => ({
      price,
      y: toY(price),
      isLabelShown: labelYs.every((labelY) => Math.abs(labelY - toY(price)) >= 13),
    })),
    timeTicks: buildTimeTicks(candles.map((candle) => candle.openTime)).map((tick) => ({
      x: toX(tick.index),
      label: tick.label,
    })),
    candles,
    slot,
    isZoomed,
  }
}
