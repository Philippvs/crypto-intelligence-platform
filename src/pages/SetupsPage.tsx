import type * as React from 'react'

import { SetupsDesk } from '../components/setups/SetupsDesk'
import { useExchanges } from '../hooks/useExchanges'
import { useSpotPrices } from '../hooks/useSpotPrices'
import { useSubmitSpotOrderPlan } from '../hooks/useSubmitSpotOrderPlan'
import { useTradeSetups } from '../hooks/useTradeSetups'

export type SetupsPageProps = {
  signedIn: boolean
  userId: string | null
  showIncomplete: boolean
  onShowIncompleteChange: (show: boolean) => void
  onLoginClick: () => void
  onAddExchangeClick: () => void
}

export const SetupsPage: React.FunctionComponent<SetupsPageProps> = ({
  signedIn,
  userId,
  showIncomplete,
  onShowIncompleteChange,
  onLoginClick,
  onAddExchangeClick,
}) => {
  const setupsQuery = useTradeSetups(signedIn)
  const setups = setupsQuery.data ?? []
  const assets = [...new Set(setups.map((row) => row.asset))]
  const spotsQuery = useSpotPrices(assets, signedIn && assets.length > 0)
  const exchangesQuery = useExchanges(userId)
  const placeSpotOrderPlan = useSubmitSpotOrderPlan(userId)

  return (
    <SetupsDesk
      signedIn={signedIn}
      setups={setups}
      spots={spotsQuery.data ?? {}}
      exchanges={exchangesQuery.data ?? []}
      showIncomplete={showIncomplete}
      loading={setupsQuery.isLoading || (assets.length > 0 && spotsQuery.isLoading)}
      error={
        setupsQuery.error instanceof Error
          ? setupsQuery.error.message
          : spotsQuery.error instanceof Error
            ? spotsQuery.error.message
            : null
      }
      onShowIncompleteChange={onShowIncompleteChange}
      onLoginClick={onLoginClick}
      onAddExchangeClick={onAddExchangeClick}
      onPlaceSpotOrderPlan={(input) => placeSpotOrderPlan.mutateAsync(input)}
      isPlacingSpotOrderPlan={placeSpotOrderPlan.isPending}
    />
  )
}
