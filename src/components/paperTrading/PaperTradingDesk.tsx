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
  Typography,
} from '@mui/material'

import type { ExchangeDocument } from '../../data/exchangeSchemas'
import type {
  ClosePaperPositionResult,
  PaperAccount,
  PaperBracket,
  PaperFill,
  PaperOrder,
  PaperPosition,
  PaperRefreshResult,
  PaperSnapshot,
} from '../../data/paperTradingSchemas'
import { formatMoney, formatSignedMoney } from '../formatMoney'
import { ClosePositionDialog } from './ClosePositionDialog'
import { CreateOrderDialog } from './CreateOrderDialog'
import { EquityCurve } from './EquityCurve'
import { FillsTable, OrdersTable, PositionsTable } from './LedgerTables'
import { OpenOrdersBySetup } from './OpenOrdersBySetup'
import { PaperSettingsForm } from './PaperSettingsForm'
import { pnlColor } from './pnlColor'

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
  /** Counts across all exchanges, because positions are shared. */
  countOrdersEndedByClose: (symbol: string) => number
  /** Rejects with the reason when nothing was closed. */
  onClosePosition: (input: {
    symbol: string
    exchangeId: string
  }) => Promise<ClosePaperPositionResult>
  onCancelOrder: (orderId: string) => void
  cancelPending: boolean
  onSaveSettings: (input: { feeRate: string }) => void
  settingsPending: boolean
  cancelError: string | null
  settingsError: string | null
}

const mono = { fontFamily: '"IBM Plex Mono", monospace' } as const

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
  countOrdersEndedByClose,
  onClosePosition,
  onCancelOrder,
  cancelPending,
  onSaveSettings,
  settingsPending,
  cancelError,
  settingsError,
}) => {
  const [orderOpen, setOrderOpen] = useState(false)
  const [closing, setClosing] = useState<PaperPosition | null>(null)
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
              ? 'Simulated. Limit orders fill against real 15-minute candles.'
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
          <Box sx={{ display: 'flex', gap: 1, '& > *': { flex: { xs: 1, sm: 'none' } } }}>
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
          </Box>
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
          sx={{
            borderBottom: 1,
            borderColor: 'divider',
            '& .MuiTab-root': { minWidth: 0, px: { xs: 1.25, sm: 2 } },
          }}
        >
          <Tab value="overview" label="Overview" />
          <Tab value="orders" label="Orders" />
          <Tab value="trades" label="Trades" />
          <Tab value="settings" label="Settings" />
        </Tabs>
      ) : null}

      {selectedIsPaper && section === 'overview' ? (
        <Stack spacing={3}>
          <EquityCurve
            snapshots={snapshots}
            initialCapital={account.initialCapital}
            rangeDays={rangeDays}
            onRangeChange={setRangeDays}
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
                value: formatMoney(portfolioValue),
                sub: `${formatSignedMoney(totalPnl)} (${totalReturnPct.toFixed(2)}%)`,
                color: pnlColor(String(totalPnl)),
              },
              {
                label: 'Cash',
                value: formatMoney(account.availableCash),
                sub: `${formatMoney(account.reservedCash)} reserved`,
              },
              { label: 'Invested', value: formatMoney(invested) },
              {
                label: 'Realized',
                value: formatSignedMoney(realized),
                color: pnlColor(String(realized)),
              },
              {
                label: 'Unrealized',
                value: formatSignedMoney(unrealized),
                color: pnlColor(String(unrealized)),
              },
              {
                label: 'Last refresh',
                value: account.lastSuccessfulRefreshAt
                  ? new Date(account.lastSuccessfulRefreshAt).toLocaleString()
                  : 'Never',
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
          <PositionsTable
            positions={openPositions}
            closeDisabled={refreshPending}
            onClose={setClosing}
          />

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

      {selectedIsPaper && section === 'trades' ? <FillsTable fills={fills} /> : null}

      {selectedIsPaper && section === 'settings' ? (
        <PaperSettingsForm
          account={account}
          saving={settingsPending}
          errorMessage={settingsError}
          onSave={onSaveSettings}
        />
      ) : null}

      {selectedIsPaper && closing !== null ? (
        <ClosePositionDialog
          position={closing}
          endedOrderCount={countOrdersEndedByClose(closing.symbol)}
          onConfirm={() =>
            onClosePosition({ symbol: closing.symbol, exchangeId: selectedExchange.id })
          }
          onDismiss={() => setClosing(null)}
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
