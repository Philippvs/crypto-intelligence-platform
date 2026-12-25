export function formatPrice(n: number): string {
  if (n >= 1000) return n.toLocaleString('en-US', { maximumFractionDigits: 2 })
  if (n >= 1) return n.toFixed(4).replace(/0+$/, '').replace(/\.$/, '')
  return n.toPrecision(4)
}
