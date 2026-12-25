import type * as React from 'react'
import { createRoute, useNavigate } from '@tanstack/react-router'
import * as v from 'valibot'

import { useAuth } from '../auth/AuthProvider'
import { chartIntervalSchema, chartRangeSchema } from '../data/marketSchemas'
import { optionalSearchParam } from '../data/schemas'
import { usesEmulators } from '../firebase'
import { IntelligencePage } from '../pages/IntelligencePage'
import { rootRoute } from './root'

const homeSearchSchema = v.object({
  asset: optionalSearchParam(
    v.pipe(
      v.string(),
      v.minLength(1),
      v.maxLength(12),
      v.transform((value) => value.trim().toUpperCase()),
    ),
  ),
  interval: optionalSearchParam(chartIntervalSchema),
  range: optionalSearchParam(chartRangeSchema),
})

const HomeRoute: React.FunctionComponent = () => {
  const { user, isLoading } = useAuth()
  const navigate = useNavigate()
  const search = homeRoute.useSearch()
  const interval = search.interval ?? '1d'
  const range = search.range ?? '6M'

  const patchSearch = (patch: {
    asset?: string
    interval?: typeof interval
    range?: typeof range
  }): void => {
    void navigate({
      to: '/',
      replace: true,
      resetScroll: false,
      search: {
        asset: patch.asset ?? search.asset,
        interval: (patch.interval ?? interval) === '1d' ? undefined : (patch.interval ?? interval),
        range: (patch.range ?? range) === '6M' ? undefined : (patch.range ?? range),
      },
    })
  }

  return (
    <IntelligencePage
      asset={search.asset}
      interval={interval}
      range={range}
      signedIn={!isLoading && user !== null}
      userId={!isLoading && user !== null ? user.uid : null}
      usesEmulators={usesEmulators}
      onLoginClick={() => {
        void navigate({ to: '/login' })
      }}
      onAssetChange={(nextAsset) => {
        patchSearch({ asset: nextAsset })
      }}
      onIntervalChange={(nextInterval) => {
        patchSearch({ interval: nextInterval })
      }}
      onRangeChange={(nextRange) => {
        patchSearch({ range: nextRange })
      }}
    />
  )
}

export const homeRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  validateSearch: (search) => v.parse(homeSearchSchema, search),
  component: HomeRoute,
})
