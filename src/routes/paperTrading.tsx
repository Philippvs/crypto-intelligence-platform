import type * as React from 'react'
import { createRoute, useNavigate } from '@tanstack/react-router'
import * as v from 'valibot'

import { useAuth } from '../auth/AuthProvider'
import type { PaperTradingSection } from '../components/paperTrading/PaperTradingDesk'
import { optionalSearchParam } from '../data/schemas'
import { PaperTradingPage } from '../pages/PaperTradingPage'
import { rootRoute } from './root'

const paperTradingSearchSchema = v.object({
  section: optionalSearchParam(v.picklist(['overview', 'orders', 'trades', 'settings'] as const)),
})

const PaperTradingRoute: React.FunctionComponent = () => {
  const { user, isLoading } = useAuth()
  const navigate = useNavigate()
  const search = paperTradingRoute.useSearch()
  const section = (search.section ?? 'overview') as PaperTradingSection

  return (
    <PaperTradingPage
      signedIn={!isLoading && user !== null}
      userId={!isLoading && user !== null ? user.uid : null}
      section={section}
      onSectionChange={(next: PaperTradingSection) => {
        void navigate({
          to: '/paper-trading',
          search: {
            section: next === 'overview' ? undefined : next,
          },
          resetScroll: false,
        })
      }}
      onLoginClick={() => {
        void navigate({ to: '/login', search: { redirect: '/paper-trading' } })
      }}
    />
  )
}

export const paperTradingRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/paper-trading',
  validateSearch: (search: Record<string, unknown>) => v.parse(paperTradingSearchSchema, search),
  component: PaperTradingRoute,
})
