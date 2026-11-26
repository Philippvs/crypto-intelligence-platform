import type * as React from 'react'
import { createRoute, useNavigate } from '@tanstack/react-router'

import { useAuth } from '../auth/AuthProvider'
import { ExchangesPage } from '../pages/ExchangesPage'
import { rootRoute } from './root'

const ExchangesRoute: React.FunctionComponent = () => {
  const { user, isLoading } = useAuth()
  const navigate = useNavigate()

  return (
    <ExchangesPage
      userId={!isLoading && user !== null ? user.uid : null}
      onLoginClick={() => {
        void navigate({ to: '/login', search: { redirect: '/exchanges' } })
      }}
      onBackToSetupsClick={() => {
        void navigate({ to: '/setups', resetScroll: false })
      }}
    />
  )
}

export const exchangesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/exchanges',
  component: ExchangesRoute,
})
