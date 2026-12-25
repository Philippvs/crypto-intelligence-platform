export function pnlColor(value: string): string {
  const n = Number(value)
  if (!Number.isFinite(n) || n === 0) return 'text.primary'
  return n > 0 ? 'success.main' : 'error.main'
}
