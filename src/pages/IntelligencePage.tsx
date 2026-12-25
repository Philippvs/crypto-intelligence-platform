import type * as React from 'react'

import { IntelligenceDashboard } from '../components/intelligence/IntelligenceDashboard'
import { deskAssetsFromAnalyses } from '../data/listAnalyzedAssets'
import { listOpenTrades } from '../data/openTrades'
import { paperHoldingsFor } from '../data/paperHoldings'
import type { ChartInterval, ChartRange, ChartZoom } from '../data/marketSchemas'
import { useAnalyzedAssets } from '../hooks/useAnalyzedAssets'
import { useLatestAnalyses } from '../hooks/useLatestAnalyses'
import { useMarketOverview } from '../hooks/useMarketOverview'
import { usePaperBrackets } from '../hooks/usePaperBrackets'
import { usePaperOrders } from '../hooks/usePaperOrders'
import { usePaperPositions } from '../hooks/usePaperPositions'
import { useYoutubeVideos } from '../hooks/useYoutubeVideos'

export type IntelligencePageProps = {
  asset: string | undefined
  interval: ChartInterval
  range: ChartRange
  zoom: ChartZoom | undefined
  shownTradeIds: readonly string[]
  signedIn: boolean
  userId: string | null
  usesEmulators: boolean
  onLoginClick: () => void
  onAssetChange: (asset: string) => void
  onIntervalChange: (interval: ChartInterval) => void
  onRangeChange: (range: ChartRange) => void
  onZoomChange: (zoom: ChartZoom | undefined) => void
  onShownTradesChange: (tradeIds: string[]) => void
}

export const IntelligencePage: React.FunctionComponent<IntelligencePageProps> = ({
  asset: assetParam,
  interval,
  range,
  zoom,
  shownTradeIds,
  signedIn,
  userId,
  usesEmulators,
  onLoginClick,
  onAssetChange,
  onIntervalChange,
  onRangeChange,
  onZoomChange,
  onShownTradesChange,
}) => {
  const assetsQuery = useAnalyzedAssets(assetParam, signedIn)
  const assets = deskAssetsFromAnalyses(assetsQuery.data ?? [], assetParam)
  const asset = assetParam ?? assets[0]

  const analysesQuery = useLatestAnalyses(asset ?? '', signedIn && asset !== undefined)
  const analyses = analysesQuery.data ?? []
  const latest = analyses[0]
  const overviewQuery = useMarketOverview(
    asset ?? '',
    latest?.id,
    signedIn && asset !== undefined && latest !== undefined,
    interval,
    range,
  )
  const videosQuery = useYoutubeVideos(
    latest?.sourceVideoIds ?? [],
    signedIn && latest !== undefined,
  )
  const positionsQuery = usePaperPositions(userId, signedIn)
  const ordersQuery = usePaperOrders(userId, signedIn)
  const bracketsQuery = usePaperBrackets(userId, signedIn)
  const holdings =
    asset !== undefined && positionsQuery.data !== undefined && ordersQuery.data !== undefined
      ? paperHoldingsFor(asset, positionsQuery.data, ordersQuery.data)
      : undefined

  const trades =
    asset !== undefined &&
    positionsQuery.data !== undefined &&
    ordersQuery.data !== undefined &&
    !bracketsQuery.isPending
      ? listOpenTrades(asset, ordersQuery.data, bracketsQuery.data ?? null, positionsQuery.data)
      : []

  return (
    <IntelligenceDashboard
      asset={asset}
      assets={assets}
      signedIn={signedIn}
      usesEmulators={usesEmulators}
      analysis={latest}
      analyses={analyses}
      analysesLoading={signedIn && asset !== undefined && analysesQuery.isLoading}
      analysesError={analysesQuery.error ? analysesQuery.error.message : null}
      overview={overviewQuery.data}
      overviewLoading={
        overviewQuery.isLoading || (signedIn && asset !== undefined && analysesQuery.isLoading)
      }
      overviewError={overviewQuery.error ? overviewQuery.error.message : null}
      videos={videosQuery.data ?? []}
      holdings={holdings}
      holdingsError={positionsQuery.isError || ordersQuery.isError}
      interval={interval}
      range={range}
      zoom={zoom}
      trades={trades}
      shownTradeIds={shownTradeIds}
      onLoginClick={onLoginClick}
      onAssetChange={onAssetChange}
      onIntervalChange={onIntervalChange}
      onRangeChange={onRangeChange}
      onZoomChange={onZoomChange}
      onShownTradesChange={onShownTradesChange}
    />
  )
}
