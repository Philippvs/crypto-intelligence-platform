import type * as React from 'react'
import { useState } from 'react'

import {
  PaperTradingDesk,
  type PaperTradingSection,
} from '../components/paperTrading/PaperTradingDesk'
import { ordersEndedByClose } from '../data/ordersEndedByClose'
import { filterByPaperExchange, pickExchange } from '../data/paperExchangeScope'
import type { PaperRefreshResult } from '../data/paperTradingSchemas'
import { useExchanges } from '../hooks/useExchanges'
import { usePaperAccount } from '../hooks/usePaperAccount'
import { usePaperBrackets } from '../hooks/usePaperBrackets'
import { usePaperFills } from '../hooks/usePaperFills'
import { usePaperOrders } from '../hooks/usePaperOrders'
import { usePaperPositions } from '../hooks/usePaperPositions'
import { usePaperSnapshots } from '../hooks/usePaperSnapshots'
import {
  useCancelPaperOrder,
  useClosePaperPosition,
  useCreatePaperOrder,
  useRefreshPaperTrading,
  useUpdatePaperSettings,
} from '../hooks/usePaperTradingMutations'

export type PaperTradingPageProps = {
  signedIn: boolean
  userId: string | null
  section: PaperTradingSection
  exchangeId: string | undefined
  onSectionChange: (section: PaperTradingSection) => void
  onExchangeChange: (exchangeId: string) => void
  onLoginClick: () => void
}

export const PaperTradingPage: React.FunctionComponent<PaperTradingPageProps> = ({
  signedIn,
  userId,
  section,
  exchangeId,
  onSectionChange,
  onExchangeChange,
  onLoginClick,
}) => {
  const accountQuery = usePaperAccount(userId, signedIn)
  const ordersQuery = usePaperOrders(userId, signedIn)
  const bracketsQuery = usePaperBrackets(userId, signedIn)
  const positionsQuery = usePaperPositions(userId, signedIn)
  const fillsQuery = usePaperFills(userId, signedIn)
  const snapshotsQuery = usePaperSnapshots(userId, signedIn)
  const exchangesQuery = useExchanges(userId)

  const createOrder = useCreatePaperOrder(userId)
  const cancelOrder = useCancelPaperOrder(userId)
  const closePosition = useClosePaperPosition(userId)
  const refresh = useRefreshPaperTrading(userId)
  const updateSettings = useUpdatePaperSettings(userId)

  const [lastRefresh, setLastRefresh] = useState<PaperRefreshResult | null>(null)

  const exchanges = exchangesQuery.data ?? []
  const brackets = bracketsQuery.data ?? []
  const selectedExchange = pickExchange(exchanges, exchangeId)
  const orders = ordersQuery.data ?? []
  const bracketIdByOrder = new Map(orders.map((order) => [order.id, order.bracketId]))
  const fills = (fillsQuery.data ?? []).map((fill) => ({
    ...fill,
    bracketId: bracketIdByOrder.get(fill.orderId),
  }))
  const ofSelected = <Row extends { exchangeId?: string; bracketId?: string | undefined }>(
    rows: Row[],
  ): Row[] =>
    selectedExchange === null
      ? []
      : filterByPaperExchange(rows, selectedExchange.id, exchanges, brackets)

  const errorMessage =
    accountQuery.error instanceof Error
      ? accountQuery.error.message
      : ordersQuery.error instanceof Error
        ? ordersQuery.error.message
        : exchangesQuery.error instanceof Error
          ? exchangesQuery.error.message
          : null

  return (
    <PaperTradingDesk
      signedIn={signedIn}
      section={section}
      onSectionChange={onSectionChange}
      onLoginClick={onLoginClick}
      exchanges={exchanges}
      selectedExchange={selectedExchange}
      onExchangeChange={onExchangeChange}
      account={accountQuery.data}
      orders={ofSelected(orders)}
      brackets={brackets}
      bracketsLoading={bracketsQuery.isLoading}
      positions={positionsQuery.data ?? []}
      fills={ofSelected(fills)}
      snapshots={snapshotsQuery.data ?? []}
      loading={accountQuery.isLoading || exchangesQuery.isLoading}
      errorMessage={errorMessage}
      refreshPending={refresh.isPending}
      lastRefresh={lastRefresh}
      onRefresh={() => {
        refresh.mutate(undefined, {
          onSuccess: (result) => setLastRefresh(result),
          onError: (error) => {
            setLastRefresh({
              success: false,
              refreshId: '',
              startedAt: new Date().toISOString(),
              completedAt: new Date().toISOString(),
              processedCandles: 0,
              processedPairs: [],
              executedOrders: 0,
              updatedPositions: 0,
              portfolioValue: '0',
              totalPnl: '0',
              snapshotId: null,
              warnings: [],
              errors: [error instanceof Error ? error.message : 'Refresh failed'],
            })
          },
        })
      }}
      onCreateOrder={async (input) => {
        await createOrder.mutateAsync(input)
      }}
      createPending={createOrder.isPending}
      countOrdersEndedByClose={(symbol) => ordersEndedByClose(symbol, orders, brackets).length}
      onClosePosition={(input) => closePosition.mutateAsync(input)}
      onCancelOrder={(orderId) => cancelOrder.mutate(orderId)}
      cancelPending={cancelOrder.isPending}
      onSaveSettings={(input) => updateSettings.mutate(input)}
      settingsPending={updateSettings.isPending}
      cancelError={cancelOrder.error?.message ?? null}
      settingsError={updateSettings.error?.message ?? null}
    />
  )
}
