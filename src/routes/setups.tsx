import type * as React from 'react'
import { createRoute, useNavigate } from '@tanstack/react-router'
import * as v from 'valibot'

import { useAuth } from '../auth/AuthProvider'
import { optionalSearchParam } from '../data/schemas'
import { SetupsPage } from '../pages/SetupsPage'
import { rootRoute } from './root'

const setupsSearchSchema = v.object({
  /** When set, incomplete setups are listed. Default hides them. */
  incomplete: optionalSearchParam(v.literal('show')),
})

const SetupsRoute: React.FunctionComponent = () => {
  const { user, isLoading } = useAuth()
  const navigate = useNavigate()
  const search = setupsRoute.useSearch()
  const showIncomplete = search.incomplete === 'show'

  return (
    <SetupsPage
      signedIn={!isLoading && user !== null}
      userId={!isLoading && user !== null ? user.uid : null}
      showIncomplete={showIncomplete}
      onShowIncompleteChange={(next) => {
        void navigate({
          to: '/setups',
          search: { incomplete: next ? 'show' : undefined },
          resetScroll: false,
        })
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
