import type * as React from 'react'
import { createRoute, useNavigate } from '@tanstack/react-router'
import * as v from 'valibot'

import { useAuth } from '../auth/AuthProvider'
import { optionalSearchParam } from '../data/schemas'
import { setupDirectionSchema } from '../data/tradeSetupSchemas'
import { SetupsPage } from '../pages/SetupsPage'
import { rootRoute } from './root'

const setupsSearchSchema = v.object({
  /** When set, only setups in this direction are listed. Default shows both. */
  side: optionalSearchParam(setupDirectionSchema),
  /** When set, incomplete setups are listed. Default hides them. */
  incomplete: optionalSearchParam(v.literal('show')),
  /** When set, setups with an active Paper trade, their own or a similar one, are hidden. Default shows them. */
  traded: optionalSearchParam(v.literal('hide')),
})

const SetupsRoute: React.FunctionComponent = () => {
  const { user, isLoading } = useAuth()
  const navigate = useNavigate()
  const search = setupsRoute.useSearch()
  const showIncomplete = search.incomplete === 'show'
  const hideTraded = search.traded === 'hide'
  const updateSearch = (patch: Partial<typeof search>): void => {
    void navigate({ to: '/setups', search: { ...search, ...patch }, resetScroll: false })
  }

  return (
    <SetupsPage
      signedIn={!isLoading && user !== null}
      userId={!isLoading && user !== null ? user.uid : null}
      side={search.side}
      onSideChange={(side) => {
        updateSearch({ side })
      }}
      showIncomplete={showIncomplete}
      onShowIncompleteChange={(next) => {
        updateSearch({ incomplete: next ? 'show' : undefined })
      }}
      hideTraded={hideTraded}
      onHideTradedChange={(next) => {
        updateSearch({ traded: next ? 'hide' : undefined })
      }}
      onLoginClick={() => {
        void navigate({
          to: '/login',
          search: { redirect: '/setups' },
        })
      }}
      onAddExchangeClick={() => {
        void navigate({ to: '/exchanges', resetScroll: false })
      }}
    />
  )
}

export const setupsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/setups',
  validateSearch: (search: Record<string, unknown>) => v.parse(setupsSearchSchema, search),
  component: SetupsRoute,
})
