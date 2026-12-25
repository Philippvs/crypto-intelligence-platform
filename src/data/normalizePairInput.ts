/** Turns "link", "LINKUSDT" or "link/usdt" into "LINK/USDT"; null when it is not a coin name. */
export function normalizePairInput(input: string): string | null {
  const compact = input.trim().toUpperCase().replace(/\s+/g, '')
  const base = compact.replace(/[/-]?USDT$/, '')
  return /^[A-Z0-9]{1,15}$/.test(base) ? `${base}/USDT` : null
}
