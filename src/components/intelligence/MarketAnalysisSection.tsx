import type * as React from 'react'
import { useState } from 'react'
import { Box, Typography } from '@mui/material'

import type { AnalysisDocument } from '../../data/analysisSchemas'
import { formatHorizonKind, resolveAnalysisHorizon } from '../../data/analysisSchemas'
import type { ChartInterval, ChartRange, ChartZoom, MarketOverview } from '../../data/marketSchemas'
import type { OpenTrade } from '../../data/openTrades'
import { MarketCandleChart } from './MarketCandleChart'
import {
  defaultZoneHorizonFilter,
  formatZoneRange,
  selectFocusZones,
  type ZoneHorizonFilter,
} from './zoneChartMath'
import {
  EmptyNote,
  Meta,
  SectionTitle,
  SegmentButton,
  SegmentRow,
  Surface,
} from './workspace.styles'

export type MarketAnalysisSectionProps = {
  overview: MarketOverview | undefined
  analysis: AnalysisDocument | undefined
  interval: ChartInterval
  range: ChartRange
  zoom: ChartZoom | undefined
  trades: readonly OpenTrade[]
  shownTradeIds: readonly string[]
  onIntervalChange: (interval: ChartInterval) => void
  onRangeChange: (range: ChartRange) => void
  onZoomChange: (zoom: ChartZoom | undefined) => void
  onShownTradesChange: (tradeIds: string[]) => void
  isLoading: boolean
}

const INTERVALS: ChartInterval[] = ['4h', '1d', '1w', '1M']
const RANGES: ChartRange[] = ['1M', '3M', '6M', '1Y', 'ALL']
const ZONE_FILTERS: Array<{ value: ZoneHorizonFilter; label: string }> = [
  { value: 'short_term', label: 'short-term' },
  { value: 'long_term', label: 'long-term' },
  { value: 'all', label: 'both' },
]

function structureLabel(value: string): string {
  return value.replaceAll('_', ' ')
}

export const MarketAnalysisSection: React.FunctionComponent<MarketAnalysisSectionProps> = ({
  overview,
  analysis,
  interval,
  range,
  zoom,
  trades,
  shownTradeIds,
  onIntervalChange,
  onRangeChange,
  onZoomChange,
  onShownTradesChange,
  isLoading,
}) => {
  const horizon = analysis !== undefined ? resolveAnalysisHorizon(analysis) : null
  const defaultFilter = defaultZoneHorizonFilter(horizon?.kind)
  const [zoneFilterOverride, setZoneFilterOverride] = useState<ZoneHorizonFilter | null>(null)
  const zoneFilter = zoneFilterOverride ?? defaultFilter
  const shownTrades = trades.filter((trade) => shownTradeIds.includes(trade.id))
  const focusRows = overview !== undefined ? selectFocusZones(overview, zoneFilter) : []

  return (
    <Surface>
      <SectionTitle>Market analysis</SectionTitle>
      <Box
        sx={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: 2,
          justifyContent: 'space-between',
          mb: 1.5,
        }}
      >
        <Box>
          <Meta sx={{ mb: 0.5 }}>Candle timeframe</Meta>
          <SegmentRow>
            {INTERVALS.map((value) => (
              <SegmentButton
                key={value}
                type="button"
                active={value === interval}
                onClick={() => {
                  onIntervalChange(value)
                }}
              >
                {value}
              </SegmentButton>
            ))}
          </SegmentRow>
        </Box>
        <Box>
          <Meta sx={{ mb: 0.5 }}>Visible range</Meta>
          <SegmentRow>
            {RANGES.map((value) => (
              <SegmentButton
                key={value}
                type="button"
                active={value === range}
                onClick={() => {
                  onRangeChange(value)
                }}
              >
                {value}
              </SegmentButton>
            ))}
          </SegmentRow>
        </Box>
        <Box>
          <Meta sx={{ mb: 0.5 }}>
            Chart zones
            {horizon ? ` · analysis ${formatHorizonKind(horizon.kind)}` : ''}
          </Meta>
          <SegmentRow>
            {ZONE_FILTERS.map((item) => (
              <SegmentButton
                key={item.value}
                type="button"
                active={zoneFilter === item.value}
                onClick={() => {
                  setZoneFilterOverride(item.value)
                }}
              >
                {item.label}
              </SegmentButton>
            ))}
          </SegmentRow>
        </Box>
      </Box>

      {trades.length > 0 ? (
        <Box role="group" aria-label="Open trades in the chart" sx={{ mb: 1.5 }}>
          <Meta sx={{ mb: 0.5 }}>Open trades</Meta>
          <SegmentRow>
            {trades.map((trade) => {
              const isShown = shownTrades.includes(trade)
              return (
                <SegmentButton
                  key={trade.id}
                  type="button"
                  active={isShown}
                  aria-pressed={isShown}
                  onClick={() => {
                    // Built from the shown trades, so IDs of closed trades drop out of the URL.
                    const others = shownTrades.filter((shown) => shown !== trade)
                    onShownTradesChange(
                      (isShown ? others : [...others, trade]).map((shown) => shown.id),
                    )
                  }}
                >
                  {trade.state.length > 0 ? `${trade.name} · ${trade.state}` : trade.name}
                </SegmentButton>
              )
            })}
          </SegmentRow>
        </Box>
      ) : null}

      {overview === undefined ? (
        <EmptyNote>{isLoading ? 'Loading market chart…' : 'Chart data unavailable.'}</EmptyNote>
      ) : (
        <>
          <MarketCandleChart
            key={`${analysis?.id ?? 'none'}-${zoneFilter}`}
            overview={overview}
            zoneFilter={zoneFilter}
            trades={shownTrades}
            zoom={zoom}
            onZoomChange={onZoomChange}
          />
          <Box sx={{ mt: 2, display: 'grid', gap: 1 }}>
            <Typography sx={{ fontFamily: 'Fraunces, Georgia, serif', fontSize: '1rem' }}>
              Multi-timeframe trend
            </Typography>
            <Box
              sx={{
                display: 'grid',
                gridTemplateColumns: { xs: '1fr', sm: 'repeat(4, minmax(0, 1fr))' },
                gap: 1,
              }}
            >
              {overview.trends.map((trend) => (
                <Box key={trend.timeframe} sx={{ border: 1, borderColor: 'divider', p: 1 }}>
                  <Meta>{trend.timeframe}</Meta>
                  <Typography sx={{ fontFamily: 'IBM Plex Mono, monospace', fontSize: '0.85rem' }}>
                    {trend.bias}
                  </Typography>
                  <Meta>{structureLabel(trend.structure)}</Meta>
                </Box>
              ))}
            </Box>
            <Meta>
              Focus zones ({zoneFilter === 'all' ? 'short + long' : formatHorizonKind(zoneFilter)}
              ):{' '}
              {focusRows.length === 0
                ? 'none matched this horizon filter'
                : focusRows
                    .map((row) => {
                      const tf = row.zone.timeframe ? ` · ${row.zone.timeframe}` : ''
                      return `${row.zone.kind} ${formatZoneRange(row.zone.low, row.zone.high)}${tf}`
                    })
                    .join('; ')}
              . Short-term hides unlabeled zones; long-term keeps them for the downside map.
            </Meta>
          </Box>
        </>
      )}
    </Surface>
  )
}
