import type * as React from 'react'
import { useMemo, useState } from 'react'
import {
  Alert,
  Box,
  Button,
  FormControl,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  Tab,
  Tabs,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material'

import type { ExchangeDocument } from '../../data/exchangeSchemas'
import { isCancellable } from '../../data/groupOrdersBySetup'
import type {
  PaperAccount,
  PaperBracket,
  PaperFill,
  PaperOrder,
  PaperPosition,
  PaperRefreshResult,
  PaperSnapshot,
} from '../../data/paperTradingSchemas'
import { CreateOrderDialog } from './CreateOrderDialog'
import { EquityCurve } from './EquityCurve'
import { OpenOrdersBySetup } from './OpenOrdersBySetup'
import { PaperSettingsForm } from './PaperSettingsForm'

export type PaperTradingSection = 'overview' | 'orders' | 'trades' | 'settings'

export type PaperTradingDeskProps = {
  signedIn: boolean
  section: PaperTradingSection
  onSectionChange: (section: PaperTradingSection) => void
  onLoginClick: () => void
  exchanges: ExchangeDocument[]
  selectedExchange: ExchangeDocument | null
  onExchangeChange: (exchangeId: string) => void
  account: PaperAccount | undefined
  orders: PaperOrder[]
  /** Trades placed from setups; used to group open orders. */
  brackets: PaperBracket[]
  bracketsLoading: boolean
  positions: PaperPosition[]
  fills: PaperFill[]
  snapshots: PaperSnapshot[]
  loading: boolean
  errorMessage: string | null
  refreshPending: boolean
  lastRefresh: PaperRefreshResult | null
  onRefresh: () => void
  onCreateOrder: (input: {
    exchangeId: string
    symbol: string
    side: 'BUY' | 'SELL'
    limitPrice: string
    quantity: string
  }) => Promise<void>
  createPending: boolean
  onCancelOrder: (orderId: string) => void
  cancelPending: boolean
  onSaveSettings: (input: { feeRate: string }) => void
  settingsPending: boolean
  cancelError: string | null
  settingsError: string | null
}

const mono = { fontFamily: '"IBM Plex Mono", monospace' } as const

function pnlColor(value: string): string {
  const n = Number(value)
  if (!Number.isFinite(n) || n === 0) return 'text.primary'
  return n > 0 ? 'success.main' : 'error.main'
}

export const PaperTradingDesk: React.FunctionComponent<PaperTradingDeskProps> = ({
  signedIn,
  section,
  onSectionChange,
  onLoginClick,
  exchanges,
  selectedExchange,
  onExchangeChange,
  account,
  orders,
  brackets,
  bracketsLoading,
  positions,
  fills,
  snapshots,
  loading,
  errorMessage,
  refreshPending,
  lastRefresh,
  onRefresh,
  onCreateOrder,
  createPending,
  onCancelOrder,
  cancelPending,
  onSaveSettings,
  settingsPending,
  cancelError,
  settingsError,
}) => {
  const [orderOpen, setOrderOpen] = useState(false)
  const [rangeDays, setRangeDays] = useState<number | null>(30)

  const openOrders = useMemo(
    () => orders.filter((order) => order.status === 'OPEN' || order.status === 'CONDITIONAL'),
    [orders],
  )
  const openPositions = useMemo(
    () => positions.filter((position) => Number(position.quantity) > 0),
    [positions],
  )

  const invested = openPositions.reduce((sum, row) => sum + Number(row.marketValue || 0), 0)
  const realized = positions.reduce((sum, row) => sum + Number(row.realizedPnl || 0), 0)
  const unrealized = openPositions.reduce((sum, row) => sum + Number(row.unrealizedPnl || 0), 0)
  const portfolioValue = account
    ? Number(account.availableCash) + Number(account.reservedCash) + invested
    : 0
  const totalPnl = account ? portfolioValue - Number(account.initialCapital) : 0
  const totalReturnPct = account ? (totalPnl / Number(account.initialCapital)) * 100 : 0

  if (!signedIn) {
    return (
      <Stack spacing={2}>
        <Typography variant="h1">Paper Trading</Typography>
        <Typography color="text.secondary">Sign in to manage your simulated ledger.</Typography>
        <Button
          type="button"
          variant="contained"
          onClick={onLoginClick}
          sx={{ alignSelf: 'start' }}
        >
          Sign in
        </Button>
      </Stack>
    )
  }

  if (loading && !account) {
    return <Typography sx={mono}>Loading paper account…</Typography>
  }

  if (errorMessage) {
    return <Alert severity="error">{errorMessage}</Alert>
  }

  if (!account) {
    return <Alert severity="warning">Paper account unavailable.</Alert>
  }

  if (selectedExchange === null) {
    return (
      <Stack spacing={2}>
        <Typography variant="h1">Paper Trading</Typography>
        <Alert severity="info">
          Add a Paper exchange under Exchanges to place simulated orders.
        </Alert>
      </Stack>
    )
  }

  const selectedIsPaper = selectedExchange.venue === 'paper'
  const sharesLedger = exchanges.filter((row) => row.venue === 'paper').length > 1

  return (
    <Stack spacing={3}>
      <Stack
        direction={{ xs: 'column', md: 'row' }}
        spacing={2}
        sx={{
          justifyContent: 'space-between',
          alignItems: { xs: 'stretch', md: 'flex-end' },
        }}
      >
        <Box>
          <Typography variant="h1">Paper Trading</Typography>
          <Typography variant="body2" color="text.secondary">
            {selectedIsPaper
              ? 'Simulated · conservative limit fills on real 15m candles'
              : `${selectedExchange.venue.toUpperCase()} · preview connection`}
          </Typography>
        </Box>
        <Stack
          direction={{ xs: 'column', sm: 'row' }}
          spacing={1}
          sx={{ alignItems: { xs: 'stretch', sm: 'center' } }}
        >
          <FormControl size="small" sx={{ minWidth: { xs: '100%', sm: 240 } }}>
            <InputLabel id="paper-account-label">Exchange</InputLabel>
            <Select
              labelId="paper-account-label"
              label="Exchange"
              value={selectedExchange.id}
              onChange={(event) => onExchangeChange(String(event.target.value))}
            >
              {exchanges.map((row) => (
                <MenuItem key={row.id} value={row.id}>
                  {row.label} · {row.venue.toUpperCase()}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
          <Button
            type="button"
            variant="outlined"
            onClick={() => setOrderOpen(true)}
            disabled={refreshPending || !selectedIsPaper}
          >
            New order
          </Button>
          <Button
            type="button"
            variant="contained"
            onClick={onRefresh}
            disabled={refreshPending || !selectedIsPaper}
            sx={mono}
          >
            {refreshPending ? 'Refreshing…' : 'Refresh'}
          </Button>
        </Stack>
      </Stack>

      {!selectedIsPaper ? (
        <Alert severity="info">
          {selectedExchange.label} is an OKX preview link. Live order sync is not connected yet —
          switch to a Paper exchange to view and manage simulated orders and trades.
        </Alert>
      ) : null}

      {selectedIsPaper && lastRefresh ? (
        <Alert severity={lastRefresh.success ? 'success' : 'warning'}>
          <Typography component="span" sx={mono} variant="body2">
            {lastRefresh.success ? 'Refresh complete' : 'Refresh incomplete'} · candles{' '}
            {lastRefresh.processedCandles} · fills {lastRefresh.executedOrders} · pairs{' '}
            {lastRefresh.processedPairs.length}
            {lastRefresh.warnings.length > 0 ? ` · ${lastRefresh.warnings.join('; ')}` : ''}
            {lastRefresh.errors.length > 0 ? ` · ${lastRefresh.errors.join('; ')}` : ''}
          </Typography>
        </Alert>
      ) : null}

      {selectedIsPaper && sharesLedger ? (
        <Typography variant="body2" sx={{ color: 'text.secondary' }}>
          Orders and trades are listed per exchange. Cash and positions are shared by all your Paper
          exchanges.
        </Typography>
      ) : null}

      {selectedIsPaper && cancelError !== null ? (
        <Alert severity="error">Order not cancelled: {cancelError}</Alert>
      ) : null}

      {selectedIsPaper ? (
        <Tabs
          value={section}
          onChange={(_event, value: PaperTradingSection) => onSectionChange(value)}
          variant="scrollable"
          scrollButtons="auto"
          allowScrollButtonsMobile
          sx={{ borderBottom: 1, borderColor: 'divider' }}
        >
          <Tab value="overview" label="Overview" />
          <Tab value="orders" label="Orders" />
          <Tab value="trades" label="Trades" />
          <Tab value="settings" label="Settings" />
        </Tabs>
      ) : null}

      {selectedIsPaper && section === 'overview' ? (
        <Stack spacing={3}>
          <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap' }}>
            {[
              { label: '7d', days: 7 },
              { label: '30d', days: 30 },
              { label: '90d', days: 90 },
              { label: 'All', days: null },
            ].map((option) => (
              <Button
                key={option.label}
                type="button"
                size="small"
                variant={rangeDays === option.days ? 'contained' : 'text'}
                onClick={() => setRangeDays(option.days)}
              >
                {option.label}
              </Button>
            ))}
          </Stack>

          <EquityCurve
            snapshots={snapshots}
            initialCapital={account.initialCapital}
            rangeDays={rangeDays}
          />

          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: { xs: '1fr 1fr', md: 'repeat(6, 1fr)' },
              gap: 2,
              borderBottom: 1,
              borderColor: 'divider',
              pb: 2,
            }}
          >
            {[
              {
                label: 'Portfolio',
                value: portfolioValue.toFixed(2),
                sub: `${totalReturnPct.toFixed(2)}% · ${totalPnl.toFixed(2)}`,
                color: pnlColor(String(totalPnl)),
              },
              {
                label: 'Cash',
                value: account.availableCash,
                sub: `reserved ${account.reservedCash}`,
              },
              { label: 'Invested', value: invested.toFixed(2) },
              { label: 'Realized', value: realized.toFixed(2), color: pnlColor(String(realized)) },
              {
                label: 'Unrealized',
                value: unrealized.toFixed(2),
                color: pnlColor(String(unrealized)),
              },
              {
                label: 'Last refresh',
                value: account.lastSuccessfulRefreshAt
                  ? new Date(account.lastSuccessfulRefreshAt).toLocaleString()
                  : '—',
              },
            ].map((kpi) => (
              <Box key={kpi.label}>
                <Typography variant="caption" color="text.secondary">
                  {kpi.label}
                </Typography>
                <Typography sx={{ ...mono, color: kpi.color ?? 'text.primary' }}>
                  {kpi.value}
                </Typography>
                {kpi.sub ? (
                  <Typography variant="caption" sx={mono} color="text.secondary">
                    {kpi.sub}
                  </Typography>
                ) : null}
              </Box>
            ))}
          </Box>

          <Typography variant="h2">Open positions</Typography>
          <PositionsTable positions={openPositions} />

          <Typography variant="h2">Open orders</Typography>
          <OpenOrdersBySetup
            orders={openOrders}
            brackets={brackets}
            bracketsLoading={bracketsLoading}
            onCancel={onCancelOrder}
            cancelPending={cancelPending}
          />
        </Stack>
      ) : null}

      {selectedIsPaper && section === 'orders' ? (
        <OrdersTable orders={orders} onCancel={onCancelOrder} cancelPending={cancelPending} />
      ) : null}

      {selectedIsPaper && section === 'trades' ? <TradesTable fills={fills} /> : null}

      {selectedIsPaper && section === 'settings' ? (
        <PaperSettingsForm
          account={account}
          saving={settingsPending}
          errorMessage={settingsError}
          onSave={onSaveSettings}
        />
      ) : null}

      {selectedIsPaper ? (
        <CreateOrderDialog
          open={orderOpen}
          account={account}
          exchangeId={selectedExchange.id}
          positions={positions}
          submitting={createPending}
          onClose={() => setOrderOpen(false)}
          onSubmit={onCreateOrder}
        />
      ) : null}
    </Stack>
  )
}

function orderPriceLabel(order: PaperOrder): string {
  if (order.type === 'STOP_MARKET' && order.triggerPrice) {
    return `stop @ ${order.triggerPrice}`
  }
  return order.limitPrice
}

function orderRoleLabel(order: PaperOrder): string {
  return order.role ?? '—'
}

const OrdersTable: React.FunctionComponent<{
  orders: PaperOrder[]
  onCancel: (orderId: string) => void
  cancelPending: boolean
}> = ({ orders, onCancel, cancelPending }) => {
  if (orders.length === 0) {
    return <Typography color="text.secondary">No orders on this exchange.</Typography>
  }
  return (
    <TableContainer
      sx={{
        overflowX: 'auto',
        WebkitOverflowScrolling: 'touch',
        maxWidth: '100%',
      }}
    >
      <Table size="small" sx={{ minWidth: 720 }}>
        <TableHead>
          <TableRow>
            <TableCell>Pair</TableCell>
            <TableCell>Side</TableCell>
            <TableCell>Type</TableCell>
            <TableCell>Role</TableCell>
            <TableCell>Price</TableCell>
            <TableCell>Qty</TableCell>
            <TableCell>Status</TableCell>
            <TableCell>Created</TableCell>
            <TableCell />
          </TableRow>
        </TableHead>
        <TableBody>
          {orders.map((order) => (
            <TableRow key={order.id}>
              <TableCell sx={mono}>{order.symbol}</TableCell>
              <TableCell sx={mono}>{order.side}</TableCell>
              <TableCell sx={mono}>{order.type}</TableCell>
              <TableCell sx={mono}>{orderRoleLabel(order)}</TableCell>
              <TableCell sx={mono}>{orderPriceLabel(order)}</TableCell>
              <TableCell sx={mono}>{order.quantity}</TableCell>
              <TableCell sx={mono}>{order.status}</TableCell>
              <TableCell sx={mono}>{new Date(order.createdAt).toLocaleString()}</TableCell>
              <TableCell>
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
    </TableContainer>
  )
}

const PositionsTable: React.FunctionComponent<{ positions: PaperPosition[] }> = ({ positions }) => {
  if (positions.length === 0) {
    return <Typography color="text.secondary">No open positions.</Typography>
  }
  return (
    <TableContainer
      sx={{
        overflowX: 'auto',
        WebkitOverflowScrolling: 'touch',
        maxWidth: '100%',
      }}
    >
      <Table size="small" sx={{ minWidth: 560 }}>
        <TableHead>
          <TableRow>
            <TableCell>Pair</TableCell>
            <TableCell>Qty</TableCell>
            <TableCell>Avg entry</TableCell>
            <TableCell>Price</TableCell>
            <TableCell>Value</TableCell>
            <TableCell>Unrealized</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {positions.map((position) => (
            <TableRow key={position.symbol}>
              <TableCell sx={mono}>{position.symbol}</TableCell>
              <TableCell sx={mono}>{position.quantity}</TableCell>
              <TableCell sx={mono}>{position.averageEntryPrice}</TableCell>
              <TableCell sx={mono}>
                {position.currentPrice}
                {position.valuationStale ? ' *' : ''}
              </TableCell>
              <TableCell sx={mono}>{position.marketValue}</TableCell>
              <TableCell sx={{ ...mono, color: pnlColor(position.unrealizedPnl) }}>
                {position.unrealizedPnl}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  )
}

const TradesTable: React.FunctionComponent<{ fills: PaperFill[] }> = ({ fills }) => {
  if (fills.length === 0) {
    return <Typography color="text.secondary">No simulated fills on this exchange.</Typography>
  }
  return (
    <TableContainer
      sx={{
        overflowX: 'auto',
        WebkitOverflowScrolling: 'touch',
        maxWidth: '100%',
      }}
    >
      <Table size="small" sx={{ minWidth: 560 }}>
        <TableHead>
          <TableRow>
            <TableCell>Pair</TableCell>
            <TableCell>Side</TableCell>
            <TableCell>Price</TableCell>
            <TableCell>Qty</TableCell>
            <TableCell>Fee</TableCell>
            <TableCell>Executed</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {fills.map((fill) => (
            <TableRow key={fill.id}>
              <TableCell sx={mono}>{fill.symbol}</TableCell>
              <TableCell sx={mono}>{fill.side}</TableCell>
              <TableCell sx={mono}>{fill.price}</TableCell>
              <TableCell sx={mono}>{fill.quantity}</TableCell>
              <TableCell sx={mono}>{fill.fee}</TableCell>
              <TableCell sx={mono}>{new Date(fill.executedAt).toLocaleString()}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  )
}
