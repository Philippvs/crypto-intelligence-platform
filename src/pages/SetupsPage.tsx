import type * as React from 'react'

import { SetupsDesk } from '../components/setups/SetupsDesk'
import { listActiveSetupTrades } from '../data/setupTrades'
import { useExchanges } from '../hooks/useExchanges'
import { usePaperBrackets } from '../hooks/usePaperBrackets'
import { usePaperOrders } from '../hooks/usePaperOrders'
import { useSpotPrices } from '../hooks/useSpotPrices'
import { useSubmitSpotOrderPlan } from '../hooks/useSubmitSpotOrderPlan'
import { useTradeSetups } from '../hooks/useTradeSetups'

export type SetupsPageProps = {
  signedIn: boolean
  userId: string | null
  showIncomplete: boolean
  onShowIncompleteChange: (show: boolean) => void
  hideTraded: boolean
  onHideTradedChange: (hide: boolean) => void
  onLoginClick: () => void
  onAddExchangeClick: () => void
}

export const SetupsPage: React.FunctionComponent<SetupsPageProps> = ({
  signedIn,
  userId,
  showIncomplete,
  onShowIncompleteChange,
  hideTraded,
  onHideTradedChange,
  onLoginClick,
  onAddExchangeClick,
}) => {
  const setupsQuery = useTradeSetups(signedIn)
  const setups = setupsQuery.data ?? []
  const assets = [...new Set(setups.map((row) => row.asset))]
  const spotsQuery = useSpotPrices(assets, signedIn && assets.length > 0)
  const exchangesQuery = useExchanges(userId)
  const bracketsQuery = usePaperBrackets(userId, signedIn)
  const ordersQuery = usePaperOrders(userId, signedIn)
  const placeSpotOrderPlan = useSubmitSpotOrderPlan(userId)

  return (
    <SetupsDesk
      signedIn={signedIn}
      setups={setups}
      spots={spotsQuery.data ?? {}}
      exchanges={exchangesQuery.data ?? []}
      trades={listActiveSetupTrades(bracketsQuery.data ?? [], ordersQuery.data ?? [])}
      tradesUnavailable={bracketsQuery.isError || ordersQuery.isError}
      showIncomplete={showIncomplete}
      hideTraded={hideTraded}
      loading={
        setupsQuery.isLoading ||
        (assets.length > 0 && spotsQuery.isLoading) ||
        (hideTraded && (bracketsQuery.isLoading || ordersQuery.isLoading))
      }
      error={
        setupsQuery.error instanceof Error
          ? setupsQuery.error.message
          : spotsQuery.error instanceof Error
            ? spotsQuery.error.message
            : null
      }
      onShowIncompleteChange={onShowIncompleteChange}
      onHideTradedChange={onHideTradedChange}
      onLoginClick={onLoginClick}
      onAddExchangeClick={onAddExchangeClick}
      onPlaceSpotOrderPlan={(input) => placeSpotOrderPlan.mutateAsync(input)}
      isPlacingSpotOrderPlan={placeSpotOrderPlan.isPending}
    />
  )
}
