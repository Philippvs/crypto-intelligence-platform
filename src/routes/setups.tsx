import type * as React from 'react'
import { createRoute, useNavigate } from '@tanstack/react-router'
import * as v from 'valibot'

import { useAuth } from '../auth/AuthProvider'
import { optionalSearchParam } from '../data/schemas'
import { SetupsPage } from '../pages/SetupsPage'
import { rootRoute } from './root'

const setupsSearchSchema = v.object({
  /** Direction of the listed setups. Default is long. */
  side: optionalSearchParam(v.picklist(['long', 'short', 'all'] as const)),
  /** When set, incomplete setups are listed. Default hides them. */
  incomplete: optionalSearchParam(v.literal('show')),
  /** Whether to list setups with an active Paper trade, their own or a similar one. Default hides them. */
  traded: optionalSearchParam(v.picklist(['show', 'hide'] as const)),
})

const SetupsRoute: React.FunctionComponent = () => {
  const { user, isLoading } = useAuth()
  const navigate = useNavigate()
  const search = setupsRoute.useSearch()
  const showIncomplete = search.incomplete === 'show'
  const hideTraded = search.traded !== 'show'
  const side = search.side ?? 'long'
  const updateSearch = (patch: Partial<typeof search>): void => {
    void navigate({ to: '/setups', search: { ...search, ...patch }, resetScroll: false })
  }

  return (
    <SetupsPage
      signedIn={!isLoading && user !== null}
      userId={!isLoading && user !== null ? user.uid : null}
      side={side === 'all' ? undefined : side}
      onSideChange={(next) => {
        updateSearch({ side: next === 'long' ? undefined : (next ?? 'all') })
      }}
      showIncomplete={showIncomplete}
      onShowIncompleteChange={(next) => {
        updateSearch({ incomplete: next ? 'show' : undefined })
      }}
      hideTraded={hideTraded}
      onHideTradedChange={(next) => {
        updateSearch({ traded: next ? undefined : 'show' })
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
