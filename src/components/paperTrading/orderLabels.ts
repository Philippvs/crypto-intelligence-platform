import type { PaperOrder } from '../../data/paperTradingSchemas'

export function orderLabel(order: Pick<PaperOrder, 'role' | 'side'>): string {
  if (order.role === 'STOP') return 'Stop'
  if (order.role === 'TAKE_PROFIT') return 'Take profit'
  return order.side === 'BUY' ? 'Buy' : 'Sell'
}

const STATUS_LABELS: Record<PaperOrder['status'], string> = {
  OPEN: 'Open',
  FILLED: 'Filled',
  CANCELLED: 'Cancelled',
  CONDITIONAL: 'Waiting',
}

/** "Waiting" orders start once a buy of the same trade fills. */
export function orderStatusLabel(status: PaperOrder['status']): string {
  return STATUS_LABELS[status]
}
