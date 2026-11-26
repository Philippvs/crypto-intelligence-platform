import type { NormalizedPriceZone, ZoneComparison, ZonePosition } from './types'

/** Normalize schema v1 (price/priceMax) and v2 (low/high) zone shapes. */
export function normalizePriceZone(raw: Record<string, unknown>): NormalizedPriceZone | null {
  const kind = typeof raw.kind === 'string' ? raw.kind : null
  if (kind === null) return null

  const low =
    typeof raw.low === 'number' ? raw.low : typeof raw.price === 'number' ? raw.price : null
  if (low === null || !Number.isFinite(low)) return null

  const highRaw =
    typeof raw.high === 'number' ? raw.high : typeof raw.priceMax === 'number' ? raw.priceMax : low
  const high = Number.isFinite(highRaw) ? highRaw : low
  if (high < low) return null

  const id =
    typeof raw.id === 'string' && raw.id.length > 0
      ? raw.id
      : `${kind}-${low}${high !== low ? `-${high}` : ''}`

  const label = typeof raw.label === 'string' && raw.label.trim().length > 0 ? raw.label : undefined
  const note = typeof raw.note === 'string' && raw.note.trim().length > 0 ? raw.note : undefined
  const timeframe =
    typeof raw.timeframe === 'string' && raw.timeframe.trim().length > 0 ? raw.timeframe : undefined

  // Omit optional keys — HTTPS callables encode `undefined` as JSON `null`.
  return {
    id,
    kind,
    low,
    high,
    ...(label !== undefined ? { label } : {}),
    ...(note !== undefined ? { note } : {}),
    ...(timeframe !== undefined ? { timeframe } : {}),
  }
}

export function normalizePriceZones(rawZones: unknown): NormalizedPriceZone[] {
  if (!Array.isArray(rawZones)) return []
  return rawZones
    .filter((zone): zone is Record<string, unknown> => zone !== null && typeof zone === 'object')
    .map(normalizePriceZone)
    .filter((zone): zone is NormalizedPriceZone => zone !== null)
}

export function comparePriceToZone(price: number, zone: NormalizedPriceZone): ZoneComparison {
  let position: ZonePosition
  let distance: number

  if (price < zone.low) {
    position = 'below'
    distance = price - zone.low
  } else if (price > zone.high) {
    position = 'above'
    distance = price - zone.high
  } else {
    position = 'inside'
    distance = 0
  }

  const reference = position === 'below' ? zone.low : position === 'above' ? zone.high : price
  const distancePct = reference === 0 ? 0 : (distance / reference) * 100

  return {
    zone,
    position,
    distance,
    distancePct,
  }
}

export function comparePriceToZones(price: number, zones: NormalizedPriceZone[]): ZoneComparison[] {
  return zones.map((zone) => comparePriceToZone(price, zone))
}

export function summarizeZoneComparisons(comparisons: ZoneComparison[]): {
  insideKinds: string[]
  nearestSupport: ZoneComparison | null
  nearestResistance: ZoneComparison | null
} {
  const insideKinds = [
    ...new Set(
      comparisons.filter((item) => item.position === 'inside').map((item) => item.zone.kind),
    ),
  ]

  const supports = comparisons.filter(
    (item) => item.zone.kind === 'support' || item.zone.kind === 'invalidation',
  )
  const resistances = comparisons.filter(
    (item) => item.zone.kind === 'resistance' || item.zone.kind === 'target',
  )

  const nearestSupport =
    supports
      .filter((item) => item.position === 'above' || item.position === 'inside')
      .sort((a, b) => Math.abs(a.distance) - Math.abs(b.distance))[0] ??
    supports.sort((a, b) => Math.abs(a.distance) - Math.abs(b.distance))[0] ??
    null

  const nearestResistance =
    resistances
      .filter((item) => item.position === 'below' || item.position === 'inside')
      .sort((a, b) => Math.abs(a.distance) - Math.abs(b.distance))[0] ??
    resistances.sort((a, b) => Math.abs(a.distance) - Math.abs(b.distance))[0] ??
    null

  return { insideKinds, nearestSupport, nearestResistance }
}
