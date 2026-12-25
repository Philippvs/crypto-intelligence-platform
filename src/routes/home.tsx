import type * as React from 'react'
import { createRoute, useNavigate } from '@tanstack/react-router'
import * as v from 'valibot'

import { useAuth } from '../auth/AuthProvider'
import { chartIntervalSchema, chartRangeSchema, type ChartZoom } from '../data/marketSchemas'
import { optionalSearchParam } from '../data/schemas'
import { usesEmulators } from '../firebase'
import { IntelligencePage } from '../pages/IntelligencePage'
import { rootRoute } from './root'

const timestampSchema = v.pipe(v.number(), v.integer(), v.minValue(0))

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
  /** Zoomed chart window in UTC milliseconds. */
  from: optionalSearchParam(timestampSchema),
  to: optionalSearchParam(timestampSchema),
  /** Open trades shown in the chart. */
  trades: optionalSearchParam(v.pipe(v.array(v.string()), v.maxLength(50))),
})

const HomeRoute: React.FunctionComponent = () => {
  const { user, isLoading } = useAuth()
  const navigate = useNavigate()
  const search = homeRoute.useSearch()
  const interval = search.interval ?? '1d'
  const range = search.range ?? '6M'
  const zoom: ChartZoom | undefined =
    search.from !== undefined && search.to !== undefined
      ? { from: search.from, to: search.to }
      : undefined

  const patchSearch = (patch: {
    asset?: string
    interval?: typeof interval
    range?: typeof range
    /** Every patch states what happens to the zoom. */
    zoom: ChartZoom | undefined
    trades?: string[]
  }): void => {
    const trades = patch.trades ?? search.trades ?? []
    void navigate({
      to: '/',
      replace: true,
      resetScroll: false,
      search: {
        asset: patch.asset ?? search.asset,
        interval: (patch.interval ?? interval) === '1d' ? undefined : (patch.interval ?? interval),
        range: (patch.range ?? range) === '6M' ? undefined : (patch.range ?? range),
        from: patch.zoom?.from,
        to: patch.zoom?.to,
        trades: trades.length > 0 ? trades : undefined,
      },
    })
  }

  return (
    <IntelligencePage
      asset={search.asset}
      interval={interval}
      range={range}
      zoom={zoom}
      shownTradeIds={search.trades ?? []}
      signedIn={!isLoading && user !== null}
      userId={!isLoading && user !== null ? user.uid : null}
      usesEmulators={usesEmulators}
      onLoginClick={() => {
        void navigate({ to: '/login' })
      }}
      onAssetChange={(nextAsset) => {
        patchSearch({ asset: nextAsset, zoom: undefined, trades: [] })
      }}
      onIntervalChange={(nextInterval) => {
        patchSearch({ interval: nextInterval, zoom })
      }}
      onRangeChange={(nextRange) => {
        patchSearch({ range: nextRange, zoom: undefined })
      }}
      onZoomChange={(nextZoom) => {
        patchSearch({ zoom: nextZoom })
      }}
      onShownTradesChange={(tradeIds) => {
        patchSearch({ zoom, trades: tradeIds })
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
