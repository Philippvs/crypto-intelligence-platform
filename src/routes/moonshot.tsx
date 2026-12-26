import type * as React from 'react'
import { createRoute, useCanGoBack, useNavigate, useRouter } from '@tanstack/react-router'
import * as v from 'valibot'

import { useAuth } from '../auth/AuthProvider'
import { coinSegments } from '../data/moonshotSchemas'
import { coinLists, coinOrders } from '../data/moonshotViews'
import { optionalSearchParam } from '../data/schemas'
import { MoonshotCoinPage } from '../pages/MoonshotCoinPage'
import { MoonshotPage } from '../pages/MoonshotPage'
import { rootRoute } from './root'

const moonshotSearchParams = v.object({
  /** Default is small caps. */
  segment: optionalSearchParam(v.picklist(coinSegments)),
  /** Default is the validated coins, the best few. */
  list: optionalSearchParam(v.picklist(coinLists)),
  /** Default is the best score. */
  sort: optionalSearchParam(v.picklist(coinOrders)),
})

function useUserId(): string | null {
  const { user, isLoading } = useAuth()
  return !isLoading && user !== null ? user.uid : null
}

const MoonshotRoute: React.FunctionComponent = () => {
  const userId = useUserId()
  const navigate = useNavigate()
  const search = moonshotRoute.useSearch()
  return (
    <MoonshotPage
      userId={userId}
      segment={search.segment ?? 'SMALL_CAP'}
      list={search.list ?? 'validated'}
      order={search.sort ?? 'score'}
      onSegmentChange={(segment) => {
        void navigate({
          to: '/moonshot',
          search: { ...search, segment: segment === 'SMALL_CAP' ? undefined : segment },
          resetScroll: false,
        })
      }}
      onListChange={(list) => {
        void navigate({
          to: '/moonshot',
          search: { ...search, list: list === 'validated' ? undefined : list },
          resetScroll: false,
        })
      }}
      onOrderChange={(sort) => {
        void navigate({
          to: '/moonshot',
          search: { ...search, sort: sort === 'score' ? undefined : sort },
          resetScroll: false,
        })
      }}
      onCoinOpen={(coinId) => {
        void navigate({ to: '/moonshot/coins/$coinId', params: { coinId } })
      }}
      onLoginClick={() => {
        void navigate({ to: '/login', search: { redirect: '/moonshot' } })
      }}
    />
  )
}

export const moonshotRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/moonshot',
  validateSearch: (search: Record<string, unknown>) => v.parse(moonshotSearchParams, search),
  component: MoonshotRoute,
})

const MoonshotCoinRoute: React.FunctionComponent = () => {
  const { coinId } = moonshotCoinRoute.useParams()
  const router = useRouter()
  const canGoBack = useCanGoBack()
  const userId = useUserId()
  const navigate = useNavigate()
  return (
    <MoonshotCoinPage
      userId={userId}
      coinId={coinId}
      onBack={() => {
        // Going back keeps the chosen list and order.
        if (canGoBack) router.history.back()
        else void navigate({ to: '/moonshot', search: {} })
      }}
      onLoginClick={() => {
        void navigate({ to: '/login', search: { redirect: `/moonshot/coins/${coinId}` } })
      }}
    />
  )
}

export const moonshotCoinRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/moonshot/coins/$coinId',
  component: MoonshotCoinRoute,
})
