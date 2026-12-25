import type * as React from 'react'
import { useState } from 'react'

import {
  PaperTradingDesk,
  type PaperTradingSection,
} from '../components/paperTrading/PaperTradingDesk'
import type { PaperRefreshResult } from '../data/paperTradingSchemas'
import { usePaperAccount } from '../hooks/usePaperAccount'
import { usePaperBrackets } from '../hooks/usePaperBrackets'
import { usePaperFills } from '../hooks/usePaperFills'
import { usePaperOrders } from '../hooks/usePaperOrders'
import { usePaperPositions } from '../hooks/usePaperPositions'
import { usePaperSnapshots } from '../hooks/usePaperSnapshots'
import {
  useCancelPaperOrder,
  useCreatePaperOrder,
  useRefreshPaperTrading,
  useUpdatePaperSettings,
} from '../hooks/usePaperTradingMutations'

export type PaperTradingPageProps = {
  signedIn: boolean
  userId: string | null
  section: PaperTradingSection
  onSectionChange: (section: PaperTradingSection) => void
  onLoginClick: () => void
}

export const PaperTradingPage: React.FunctionComponent<PaperTradingPageProps> = ({
  signedIn,
  userId,
  section,
  onSectionChange,
  onLoginClick,
}) => {
  const accountQuery = usePaperAccount(userId, signedIn)
  const ordersQuery = usePaperOrders(userId, signedIn)
  const bracketsQuery = usePaperBrackets(userId, signedIn)
  const positionsQuery = usePaperPositions(userId, signedIn)
  const fillsQuery = usePaperFills(userId, signedIn)
  const snapshotsQuery = usePaperSnapshots(userId, signedIn)

  const createOrder = useCreatePaperOrder(userId)
  const cancelOrder = useCancelPaperOrder(userId)
  const refresh = useRefreshPaperTrading(userId)
  const updateSettings = useUpdatePaperSettings(userId)

  const [lastRefresh, setLastRefresh] = useState<PaperRefreshResult | null>(null)

  const errorMessage =
    accountQuery.error instanceof Error
      ? accountQuery.error.message
      : ordersQuery.error instanceof Error
        ? ordersQuery.error.message
        : null

  return (
    <PaperTradingDesk
      signedIn={signedIn}
      section={section}
      onSectionChange={onSectionChange}
      onLoginClick={onLoginClick}
      account={accountQuery.data}
      orders={ordersQuery.data ?? []}
      brackets={bracketsQuery.data ?? []}
      bracketsLoading={bracketsQuery.isLoading}
      positions={positionsQuery.data ?? []}
      fills={fillsQuery.data ?? []}
      snapshots={snapshotsQuery.data ?? []}
      loading={accountQuery.isLoading}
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
      onCancelOrder={(orderId) => cancelOrder.mutate(orderId)}
      cancelPending={cancelOrder.isPending}
      onSaveSettings={(input) => updateSettings.mutate(input)}
      settingsPending={updateSettings.isPending}
      cancelError={cancelOrder.error?.message ?? null}
      settingsError={updateSettings.error?.message ?? null}
    />
  )
}
