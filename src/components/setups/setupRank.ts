import { compareSpotToEntry, type TradeSetupDocument } from '../../data/tradeSetupSchemas'

export type RankedSetup = TradeSetupDocument & {
  spot: number | null
  position: 'below' | 'inside' | 'above' | 'unknown'
  distancePct: number
}

function positionRank(position: RankedSetup['position']): number {
  if (position === 'inside') return 0
  if (position === 'above' || position === 'below') return 1
  return 2
}

export function rankSetupsForDesk(
  setups: readonly TradeSetupDocument[],
  spots: Readonly<Record<string, { spot: { price: number } }>>,
): RankedSetup[] {
  const ranked: RankedSetup[] = setups.map((setup) => {
    const price = spots[setup.asset]?.spot.price
    if (price === undefined) {
      return { ...setup, spot: null, position: 'unknown', distancePct: Number.POSITIVE_INFINITY }
    }
    const cmp = compareSpotToEntry(price, setup.entryLow, setup.entryHigh)
    return { ...setup, spot: price, position: cmp.position, distancePct: cmp.distancePct }
  })

  return ranked.sort((a, b) => {
    const completeness =
      Number(a.completeness === 'incomplete') - Number(b.completeness === 'incomplete')
    if (completeness !== 0) return completeness
    const pos = positionRank(a.position) - positionRank(b.position)
    if (pos !== 0) return pos
    return Math.abs(a.distancePct) - Math.abs(b.distancePct)
  })
}
