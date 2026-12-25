import type { TradeSetupDocument } from '../../data/tradeSetupSchemas'

export type LadderLevel = {
  kind: 'target' | 'entry' | 'now' | 'stop'
  label: string
  price: number
  /** Upper end of the entry zone. */
  priceHigh?: number
}

/** All price levels of a setup from highest to lowest, with the current price in its place. */
export function buildSetupLadder(
  setup: Pick<TradeSetupDocument, 'entryLow' | 'entryHigh' | 'stop' | 'targets'>,
  spot: number | null,
): LadderLevel[] {
  const targets = [...(setup.targets ?? [])]
  const levels: LadderLevel[] = targets.map((price) => ({ kind: 'target', label: 'Target', price }))
  levels.push({
    kind: 'entry',
    label: 'Entry',
    price: setup.entryLow,
    priceHigh: setup.entryHigh,
  })
  if (setup.stop != null) levels.push({ kind: 'stop', label: 'Stop', price: setup.stop })
  if (spot !== null) {
    const inZone = spot >= setup.entryLow && spot <= setup.entryHigh
    levels.push({ kind: 'now', label: inZone ? 'Now, in entry zone' : 'Now', price: spot })
  }
  // The zone sorts by its upper end, so a price inside it lands right below.
  return levels.sort((a, b) => (b.priceHigh ?? b.price) - (a.priceHigh ?? a.price))
}
