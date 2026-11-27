/** Compact spot label that stays readable from sats-level alts to BTC. */
export function formatSpot(price: number, quote = ''): string {
  const digits = price >= 1000 ? 2 : price >= 1 ? 4 : 5
  const value = price.toFixed(digits)
  return quote.length > 0 ? `${value} ${quote}` : value
}
