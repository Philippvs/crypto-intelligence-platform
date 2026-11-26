import Decimal from 'decimal.js'

Decimal.set({ precision: 40, rounding: Decimal.ROUND_HALF_UP })

export type DecimalInput = string | number | Decimal

export function d(value: DecimalInput): Decimal {
  return value instanceof Decimal ? value : new Decimal(value)
}

export function toMoneyString(value: DecimalInput): string {
  return d(value).toFixed()
}

export function moneyAdd(...values: DecimalInput[]): string {
  return toMoneyString(values.reduce<Decimal>((sum, value) => sum.plus(d(value)), new Decimal(0)))
}

export function moneySub(a: DecimalInput, b: DecimalInput): string {
  return toMoneyString(d(a).minus(d(b)))
}

export function moneyMul(a: DecimalInput, b: DecimalInput): string {
  return toMoneyString(d(a).times(d(b)))
}

export function moneyDiv(a: DecimalInput, b: DecimalInput): string {
  return toMoneyString(d(a).div(d(b)))
}

export function moneyCmp(a: DecimalInput, b: DecimalInput): number {
  return d(a).cmp(d(b))
}

export function moneyIsZero(a: DecimalInput): boolean {
  return d(a).isZero()
}

export function moneyIsPositive(a: DecimalInput): boolean {
  return d(a).gt(0)
}

export function moneyMax(a: DecimalInput, b: DecimalInput): string {
  return toMoneyString(Decimal.max(d(a), d(b)))
}

export function moneyMin(a: DecimalInput, b: DecimalInput): string {
  return toMoneyString(Decimal.min(d(a), d(b)))
}
