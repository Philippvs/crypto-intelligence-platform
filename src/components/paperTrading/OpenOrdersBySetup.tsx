import type * as React from 'react'
import { Alert, Button, Stack, TableBody, TableRow, Typography } from '@mui/material'

import { groupOrdersBySetup, isCancellable, type SetupOrders } from '../../data/groupOrdersBySetup'
import type { PaperBracket, PaperOrder } from '../../data/paperTradingSchemas'
import { describeTrades, listActiveSetupTrades } from '../../data/setupTrades'
import { formatPrice } from '../formatPrice'
import {
  HiddenTableHead,
  LadderCell,
  LadderPrice,
  LadderRow,
  LadderTable,
  SetupGroup,
  SetupGroupHead,
  TradeBlock,
  TradeLine,
  type OrderTone,
} from './openOrders.styles'

export type OpenOrdersBySetupProps = {
  orders: PaperOrder[]
  brackets: PaperBracket[]
  bracketsLoading: boolean
  onCancel: (orderId: string) => void
  cancelPending: boolean
}

function orderTone(order: PaperOrder): OrderTone {
  if (order.role === 'STOP') return 'stop'
  return order.side === 'BUY' ? 'buy' : 'takeProfit'
}

function orderLabel(order: PaperOrder): string {
  if (order.role === 'STOP') return 'Stop'
  if (order.role === 'TAKE_PROFIT') return 'Take profit'
  return order.side === 'BUY' ? 'Buy' : 'Sell'
}

function formatQuantity(order: PaperOrder): string {
  const asset = order.symbol.split('/')[0] ?? ''
  const amount = Number(order.quantity).toLocaleString('en-US', { maximumSignificantDigits: 4 })
  return `${amount} ${asset}`
}

type OrderLadderProps = {
  label: string
  orders: PaperOrder[]
  showPair: boolean
  onCancel: (orderId: string) => void
  cancelPending: boolean
}

const OrderLadder: React.FunctionComponent<OrderLadderProps> = ({
  label,
  orders,
  showPair,
  onCancel,
  cancelPending,
}) => (
  <LadderTable size="small" aria-label={label}>
    <colgroup>
      <col style={{ width: '25%' }} />
      <col style={{ width: '23%' }} />
      <col style={{ width: '31%' }} />
      <col style={{ width: '21%' }} />
    </colgroup>
    <HiddenTableHead>
      <TableRow>
        <LadderCell>Order</LadderCell>
        <LadderCell>Price</LadderCell>
        <LadderCell>Quantity</LadderCell>
        <LadderCell>Action</LadderCell>
      </TableRow>
    </HiddenTableHead>
    <TableBody>
      {orders.map((order) => (
        <LadderRow key={order.id}>
          <LadderCell>
            {orderLabel(order)}
            {showPair ? (
              <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                {order.symbol}
              </Typography>
            ) : null}
          </LadderCell>
          <LadderCell align="right">
            <LadderPrice tone={orderTone(order)}>
              {formatPrice(Number(order.triggerPrice ?? order.limitPrice))}
            </LadderPrice>
          </LadderCell>
          <LadderCell align="right" sx={{ fontFamily: '"IBM Plex Mono", monospace' }}>
            {formatQuantity(order)}
          </LadderCell>
          <LadderCell align="right">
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
          </LadderCell>
        </LadderRow>
      ))}
    </TableBody>
  </LadderTable>
)

type SetupBlockProps = {
  group: SetupOrders<PaperBracket>
  onCancel: (orderId: string) => void
  cancelPending: boolean
}

const SetupBlock: React.FunctionComponent<SetupBlockProps> = ({
  group,
  onCancel,
  cancelPending,
}) => {
  const first = group.trades[0]
  const bracket = first?.bracket ?? null
  const name = bracket?.asset ?? first?.orders[0]?.symbol ?? 'Trade'

  return (
    <SetupGroup>
      <SetupGroupHead>
        <Typography variant="h3">{name} setup</Typography>
        <Typography variant="body2" sx={{ color: 'text.secondary' }}>
          {bracket !== null
            ? `Entry ${formatPrice(Number(bracket.entryLow))}–${formatPrice(Number(bracket.entryHigh))}`
            : 'Setup details could not be loaded'}
        </Typography>
      </SetupGroupHead>
      {group.trades.map((trade, index) => {
        const state =
          trade.bracket !== null
            ? describeTrades(listActiveSetupTrades([trade.bracket], trade.orders))
            : ''
        const waiting = trade.orders.some((order) => order.status === 'CONDITIONAL')
        const title = group.trades.length > 1 ? `Trade ${index + 1}: ` : ''
        return (
          <TradeBlock key={trade.bracketId}>
            {trade.bracket !== null ? (
              <TradeLine>
                {title}
                {formatPrice(Number(trade.bracket.quoteAmount))} {trade.bracket.quoteCurrency},
                placed {new Date(trade.bracket.createdAt).toLocaleDateString()}
                {state.length > 0 ? `, ${state}` : ''}
                {waiting ? '. Take-profits and stop start after the first buy.' : ''}
              </TradeLine>
            ) : null}
            <OrderLadder
              label={`${name} setup, trade ${index + 1}`}
              orders={trade.orders}
              showPair={false}
              onCancel={onCancel}
              cancelPending={cancelPending}
            />
          </TradeBlock>
        )
      })}
    </SetupGroup>
  )
}

/** Open orders as one price ladder per trade, grouped by the setup they came from. */
export const OpenOrdersBySetup: React.FunctionComponent<OpenOrdersBySetupProps> = ({
  orders,
  brackets,
  bracketsLoading,
  onCancel,
  cancelPending,
}) => {
  if (orders.length === 0) {
    return <Typography color="text.secondary">No open orders.</Typography>
  }
  if (bracketsLoading) {
    return <Typography color="text.secondary">Loading open orders…</Typography>
  }

  const { setups, manual } = groupOrdersBySetup(orders, brackets)
  const detailsMissing = setups.some((group) => group.trades.some((trade) => !trade.bracket))

  return (
    <Stack spacing={2} sx={{ maxWidth: 720 }}>
      {detailsMissing ? (
        <Alert severity="warning">
          Some setup details could not be loaded. All open orders are still listed.
        </Alert>
      ) : null}
      {setups.map((group) => (
        <SetupBlock
          key={group.key}
          group={group}
          onCancel={onCancel}
          cancelPending={cancelPending}
        />
      ))}
      {manual.length > 0 ? (
        <SetupGroup>
          <SetupGroupHead>
            <Typography variant="h3">Without a setup</Typography>
          </SetupGroupHead>
          <OrderLadder
            label="Orders without a setup"
            orders={manual}
            showPair
            onCancel={onCancel}
            cancelPending={cancelPending}
          />
        </SetupGroup>
      ) : null}
    </Stack>
  )
}
