import type * as React from 'react'
import { Alert, Typography } from '@mui/material'

import type { AnalysisDocument } from '../../data/analysisSchemas'
import type { YoutubeVideoSummary } from '../../data/getYoutubeVideos'
import type { OpenTrade } from '../../data/openTrades'
import type { PaperHoldings } from '../../data/paperHoldings'
import type { ChartInterval, ChartRange, ChartZoom, MarketOverview } from '../../data/marketSchemas'
import { AIIntelligenceSection } from './AIIntelligenceSection'
import { CoinHeader } from './CoinHeader'
import { CrossDomainInsights } from './CrossDomainInsights'
import { IntelligenceHistory } from './IntelligenceHistory'
import { IntelligenceOverview } from './IntelligenceOverview'
import { MarketAnalysisSection } from './MarketAnalysisSection'
import { PortfolioSection } from './PortfolioSection'
import { TwoCol, Workspace } from './workspace.styles'

export type IntelligenceDashboardProps = {
  asset: string | undefined
  assets: string[]
  signedIn: boolean
  usesEmulators: boolean
  analysis: AnalysisDocument | undefined
  analyses: AnalysisDocument[]
  analysesLoading: boolean
  analysesError: string | null
  overview: MarketOverview | undefined
  overviewLoading: boolean
  overviewError: string | null
  videos: YoutubeVideoSummary[]
  holdings: PaperHoldings | undefined
  holdingsError: boolean
  interval: ChartInterval
  range: ChartRange
  zoom: ChartZoom | undefined
  trades: readonly OpenTrade[]
  shownTradeIds: readonly string[]
  onLoginClick: () => void
  onAssetChange: (asset: string) => void
  onIntervalChange: (interval: ChartInterval) => void
  onRangeChange: (range: ChartRange) => void
  onZoomChange: (zoom: ChartZoom | undefined) => void
  onShownTradesChange: (tradeIds: string[]) => void
}

export const IntelligenceDashboard: React.FunctionComponent<IntelligenceDashboardProps> = ({
  asset,
  assets,
  signedIn,
  usesEmulators,
  analysis,
  analyses,
  analysesLoading,
  analysesError,
  overview,
  overviewLoading,
  overviewError,
  videos,
  holdings,
  holdingsError,
  interval,
  range,
  zoom,
  trades,
  shownTradeIds,
  onLoginClick,
  onAssetChange,
  onIntervalChange,
  onRangeChange,
  onZoomChange,
  onShownTradesChange,
}) => {
  const previous = analyses.length > 1 ? analyses[1] : undefined

  return (
    <Workspace>
      {!signedIn ? (
        <Alert
          severity="info"
          action={
            <Typography
              component="button"
              onClick={onLoginClick}
              sx={{
                border: 0,
                background: 'none',
                cursor: 'pointer',
                fontFamily: 'IBM Plex Mono, monospace',
                color: 'primary.main',
              }}
            >
              Sign in
            </Typography>
          }
        >
          Sign in to load the crypto intelligence workspace.
        </Alert>
      ) : null}

      {usesEmulators ? (
        <Alert severity="warning">
          Emulators are active. Live Tenor data needs the production project.
        </Alert>
      ) : null}

      {signedIn && overviewError !== null ? <Alert severity="error">{overviewError}</Alert> : null}
      {signedIn && analysesError !== null ? <Alert severity="error">{analysesError}</Alert> : null}

      <CoinHeader asset={asset} assets={assets} overview={overview} onAssetChange={onAssetChange} />

      <IntelligenceOverview
        overview={overview}
        analysis={analysis}
        previous={previous}
        holdings={holdings}
        sourceCount={videos.length || (analysis?.sourceVideoIds.length ?? 0)}
      />

      <MarketAnalysisSection
        key={analysis?.id ?? asset ?? 'market'}
        overview={overview}
        analysis={analysis}
        interval={interval}
        range={range}
        zoom={zoom}
        trades={trades}
        shownTradeIds={shownTradeIds}
        onIntervalChange={onIntervalChange}
        onRangeChange={onRangeChange}
        onZoomChange={onZoomChange}
        onShownTradesChange={onShownTradesChange}
        isLoading={signedIn && overviewLoading}
      />

      <TwoCol>
        <AIIntelligenceSection analysis={analysis} previous={previous} videos={videos} />
        <PortfolioSection asset={asset} holdings={holdings} holdingsError={holdingsError} />
      </TwoCol>

      <CrossDomainInsights overview={overview} analysis={analysis} />

      <IntelligenceHistory analyses={analyses} />

      {signedIn && asset === undefined && !analysesLoading ? (
        <Alert severity="info">
          No analyses in the database yet. Ask Grok to save one and it will appear here.
        </Alert>
      ) : null}
    </Workspace>
  )
}
