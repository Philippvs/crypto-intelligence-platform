import type { OpenTrade, TradeLevelKind } from '../../data/openTrades'
import { formatPrice } from '../formatPrice'

export type LabeledLevel = { id: string; kind: TradeLevelKind; price: number; label: string }

const KIND_LABELS: Record<TradeLevelKind, string> = {
  averageEntry: 'Avg entry',
  entry: 'Entry',
  buy: 'Buy',
  sell: 'Sell',
  takeProfit: 'TP',
  stop: 'Stop',
}

/** Levels of all shown trades. The trade is named only when there is more than one. */
export function labelTradeLevels(trades: readonly OpenTrade[]): LabeledLevel[] {
  return trades.flatMap((trade) =>
    trade.levels.map((level) => ({
      id: `${trade.id}:${level.kind}:${String(level.price)}`,
      kind: level.kind,
      price: level.price,
      label: `${trades.length > 1 ? `${trade.shortName} ` : ''}${KIND_LABELS[level.kind]} ${formatPrice(level.price)}`,
    })),
  )
}
