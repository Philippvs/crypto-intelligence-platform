/** Quote-currency amount with two decimals, e.g. "8,149.80". */
export function formatMoney(value: number | string): string {
  const n = Number(value)
  if (!Number.isFinite(n)) return '—'
  // Avoid "-0.00" for tiny rounding leftovers.
  const rounded = Math.abs(n) < 0.005 ? 0 : n
  return rounded.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

export function formatSignedMoney(value: number | string): string {
  const text = formatMoney(value)
  return Number(value) >= 0.005 ? `+${text}` : text
}
