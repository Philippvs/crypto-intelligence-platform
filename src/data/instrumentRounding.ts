function decimalPlaces(step: string): number {
  const trimmed = step.trim()
  const dot = trimmed.indexOf('.')
  if (dot < 0) return 0
  return trimmed.length - dot - 1
}

function toScaledInt(value: number, places: number): bigint {
  const factor = 10 ** places
  return BigInt(Math.floor(value * factor + Number.EPSILON))
}

function fromScaledInt(scaled: bigint, places: number): number {
  const factor = 10 ** places
  return Number(scaled) / factor
}

export function roundDownToLot(qty: number, lotSz: string): number {
  if (!(qty > 0) || !Number.isFinite(qty)) return 0
  const places = Math.max(decimalPlaces(lotSz), 0)
  const lotPlaces = decimalPlaces(lotSz)
  const scale = Math.max(places, lotPlaces)
  const qtyScaled = toScaledInt(qty, scale)
  const lotScaled = toScaledInt(Number(lotSz), scale)
  if (lotScaled <= 0n) return 0
  const lots = qtyScaled / lotScaled
  return fromScaledInt(lots * lotScaled, scale)
}

export function distributeByPercentages(
  total: number,
  weights: number[],
  lotSz: string,
): { parts: number[]; residual: number } {
  if (!(total > 0) || !Number.isFinite(total) || weights.length === 0) {
    return { parts: weights.map(() => 0), residual: Math.max(0, total) }
  }
  const weightSum = weights.reduce((a, b) => a + b, 0)
  if (!(weightSum > 0)) {
    return { parts: weights.map(() => 0), residual: total }
  }

  const parts = weights.map((w) => roundDownToLot((total * w) / weightSum, lotSz))
  const allocated = parts.reduce((a, b) => a + b, 0)
  const residual = Math.max(0, total - allocated)
  return { parts, residual }
}
