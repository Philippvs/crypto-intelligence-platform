import type * as React from 'react'
import { Button, Table, TableBody, TableCell, TableHead, TableRow, Typography } from '@mui/material'

import { isCancellable } from '../../data/groupOrdersBySetup'
import type { PaperFill, PaperOrder, PaperPosition } from '../../data/paperTradingSchemas'
import { formatMoney, formatSignedMoney } from '../formatMoney'
import { formatPrice } from '../formatPrice'
import { orderLabel, orderStatusLabel } from './orderLabels'
import { pnlColor } from './pnlColor'

const mono = { fontFamily: '"IBM Plex Mono", monospace' } as const
/** Phones move these columns into a second line below the first cell. */
const wide = { ...mono, display: { xs: 'none', md: 'table-cell' } } as const
const tight = { '& th, & td': { px: { xs: 1, md: 2 } } } as const

const PhoneLine: React.FunctionComponent<{ children: React.ReactNode }> = ({ children }) => (
  <Typography variant="body2" sx={{ display: { md: 'none' }, color: 'text.secondary' }}>
    {children}
  </Typography>
)

function shortDate(iso: string): string {
  return new Date(iso).toLocaleDateString()
}

function quantityOf(row: { quantity: string; symbol: string }): string {
  const amount = Number(row.quantity).toLocaleString('en-US', { maximumSignificantDigits: 4 })
  return `${amount} ${row.symbol.split('/')[0] ?? ''}`
}

export type OrdersTableProps = {
  orders: PaperOrder[]
  onCancel: (orderId: string) => void
  cancelPending: boolean
}

export const OrdersTable: React.FunctionComponent<OrdersTableProps> = ({
  orders,
  onCancel,
  cancelPending,
}) => {
  if (orders.length === 0) {
    return <Typography color="text.secondary">No orders on this exchange.</Typography>
  }
  return (
    <Table size="small" sx={tight}>
      <TableHead>
        <TableRow>
          <TableCell>Order</TableCell>
          <TableCell sx={{ display: wide.display }}>Pair</TableCell>
          <TableCell align="right">Price</TableCell>
          <TableCell align="right" sx={{ display: wide.display }}>
            Quantity
          </TableCell>
          <TableCell>Status</TableCell>
          <TableCell sx={{ display: wide.display }}>Created</TableCell>
          <TableCell />
        </TableRow>
      </TableHead>
      <TableBody>
        {orders.map((order) => (
          <TableRow key={order.id}>
            <TableCell>
              <span>{orderLabel(order)}</span>
              <PhoneLine>
                {quantityOf(order)}, {shortDate(order.createdAt)}
              </PhoneLine>
            </TableCell>
            <TableCell sx={wide}>{order.symbol}</TableCell>
            <TableCell align="right" sx={mono}>
              {formatPrice(Number(order.triggerPrice ?? order.limitPrice))}
            </TableCell>
            <TableCell align="right" sx={wide}>
              {order.quantity}
            </TableCell>
            <TableCell>{orderStatusLabel(order.status)}</TableCell>
            <TableCell sx={wide}>{new Date(order.createdAt).toLocaleString()}</TableCell>
            <TableCell align="right">
              {isCancellable(order) ? (
                <Button
                  type="button"
                  size="small"
                  disabled={cancelPending}
                  onClick={() => onCancel(order.id)}
                >
                  Cancel
                </Button>
              ) : null}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}

export type PositionsTableProps = {
  positions: PaperPosition[]
  closeDisabled: boolean
  onClose: (position: PaperPosition) => void
}

export const PositionsTable: React.FunctionComponent<PositionsTableProps> = ({
  positions,
  closeDisabled,
  onClose,
}) => {
  if (positions.length === 0) {
    return <Typography color="text.secondary">No open positions.</Typography>
  }
  return (
    <Table size="small" sx={tight}>
      <TableHead>
        <TableRow>
          <TableCell>Pair</TableCell>
          <TableCell align="right" sx={{ display: wide.display }}>
            Quantity
          </TableCell>
          <TableCell align="right" sx={{ display: wide.display }}>
            Average entry
          </TableCell>
          <TableCell align="right" sx={{ display: wide.display }}>
            Price
          </TableCell>
          <TableCell align="right">Value</TableCell>
          <TableCell align="right">Unrealized</TableCell>
          <TableCell />
        </TableRow>
      </TableHead>
      <TableBody>
        {positions.map((position) => {
          const price = `${formatPrice(Number(position.currentPrice))}${position.valuationStale ? ' (old)' : ''}`
          return (
            <TableRow key={position.symbol}>
              <TableCell sx={mono}>
                <span>{position.symbol}</span>
                <PhoneLine>
                  {quantityOf(position)} at {formatPrice(Number(position.averageEntryPrice))}, now{' '}
                  {price}
                </PhoneLine>
              </TableCell>
              <TableCell align="right" sx={wide}>
                {position.quantity}
              </TableCell>
              <TableCell align="right" sx={wide}>
                {formatPrice(Number(position.averageEntryPrice))}
              </TableCell>
              <TableCell align="right" sx={wide}>
                {price}
              </TableCell>
              <TableCell align="right" sx={mono}>
                {formatMoney(position.marketValue)}
              </TableCell>
              <TableCell align="right" sx={{ ...mono, color: pnlColor(position.unrealizedPnl) }}>
                {formatSignedMoney(position.unrealizedPnl)}
              </TableCell>
              <TableCell align="right">
                <Button
                  type="button"
                  size="small"
                  disabled={closeDisabled}
                  aria-label={`Close ${position.symbol} position`}
                  onClick={() => onClose(position)}
                >
                  Close
                </Button>
              </TableCell>
            </TableRow>
          )
        })}
      </TableBody>
    </Table>
  )
}

export type FillsTableProps = {
  fills: PaperFill[]
}

export const FillsTable: React.FunctionComponent<FillsTableProps> = ({ fills }) => {
  if (fills.length === 0) {
    return <Typography color="text.secondary">No simulated fills on this exchange.</Typography>
  }
  return (
    <Table size="small" sx={tight}>
      <TableHead>
        <TableRow>
          <TableCell>Pair</TableCell>
          <TableCell>Side</TableCell>
          <TableCell align="right">Price</TableCell>
          <TableCell align="right" sx={{ display: wide.display }}>
            Quantity
          </TableCell>
          <TableCell align="right">Fee</TableCell>
          <TableCell sx={{ display: wide.display }}>Executed</TableCell>
        </TableRow>
      </TableHead>
      <TableBody>
        {fills.map((fill) => (
          <TableRow key={fill.id}>
            <TableCell sx={mono}>
              <span>{fill.symbol}</span>
              <PhoneLine>
                {quantityOf(fill)}, {shortDate(fill.executedAt)}
              </PhoneLine>
            </TableCell>
            <TableCell>{fill.side === 'BUY' ? 'Buy' : 'Sell'}</TableCell>
            <TableCell align="right" sx={mono}>
              {formatPrice(Number(fill.price))}
            </TableCell>
            <TableCell align="right" sx={wide}>
              {fill.quantity}
            </TableCell>
            <TableCell align="right" sx={mono}>
              {formatMoney(fill.fee)}
            </TableCell>
            <TableCell sx={wide}>{new Date(fill.executedAt).toLocaleString()}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}
