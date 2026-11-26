import type * as React from 'react'
import { createRoute, useNavigate } from '@tanstack/react-router'

import { useAuth } from '../auth/AuthProvider'
import { SetupsPage } from '../pages/SetupsPage'
import { rootRoute } from './root'

const SetupsRoute: React.FunctionComponent = () => {
  const { user, isLoading } = useAuth()
  const navigate = useNavigate()

  return (
    <SetupsPage
      signedIn={!isLoading && user !== null}
      userId={!isLoading && user !== null ? user.uid : null}
      onLoginClick={() => {
        void navigate({ to: '/login', search: { redirect: '/setups' } })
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
  component: SetupsRoute,
})
