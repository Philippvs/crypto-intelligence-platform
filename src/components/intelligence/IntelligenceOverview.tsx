import type * as React from 'react'
import { Stack, Typography } from '@mui/material'

import type { AnalysisDocument } from '../../data/analysisSchemas'
import {
  deriveAnalysisStatus,
  formatHorizonKind,
  resolveAnalysisHorizon,
} from '../../data/analysisSchemas'
import type { PaperHoldings } from '../../data/paperHoldings'
import type { MarketOverview } from '../../data/marketSchemas'
import { formatMoney } from '../formatMoney'
import { formatZoneRange } from './zoneChartMath'
import {
  EmptyNote,
  Meta,
  OverviewGrid,
  OverviewPanel,
  PanelLabel,
  StatusChip,
} from './workspace.styles'

export type IntelligenceOverviewProps = {
  overview: MarketOverview | undefined
  analysis: AnalysisDocument | undefined
  previous: AnalysisDocument | undefined
  sourceCount: number
  /** Undefined while loading or when it could not be loaded. */
  holdings: PaperHoldings | undefined
}

function structureLabel(value: string): string {
  return value.replaceAll('_', ' ')
}

export const IntelligenceOverview: React.FunctionComponent<IntelligenceOverviewProps> = ({
  overview,
  analysis,
  previous,
  sourceCount,
  holdings,
}) => {
  const status = analysis ? deriveAnalysisStatus(analysis, previous) : null
  const horizon = analysis ? resolveAnalysisHorizon(analysis) : null
  const support = overview?.summary.nearestSupport
  const openOrders =
    holdings === undefined
      ? 0
      : holdings.buys.length + holdings.sells.length + holdings.stops.length
  const resistance = overview?.summary.nearestResistance

  return (
    <OverviewGrid>
      <OverviewPanel>
        <PanelLabel>Market analysis</PanelLabel>
        {overview === undefined ? (
          <EmptyNote>Market overview unavailable.</EmptyNote>
        ) : (
          <>
            <Typography sx={{ fontFamily: 'Fraunces, Georgia, serif' }}>
              Spot structure vs nearest zones
            </Typography>
            <Stack spacing={0.25}>
              {overview.trends.map((trend) => (
                <Meta key={trend.timeframe}>
                  {trend.timeframe}: {trend.bias} · {structureLabel(trend.structure)}
                </Meta>
              ))}
            </Stack>
            <Meta>
              Support{' '}
              {support ? formatZoneRange(support.zone.low, support.zone.high) : 'Unavailable'}
              {' · '}
              Resist{' '}
              {resistance
                ? formatZoneRange(resistance.zone.low, resistance.zone.high)
                : 'Unavailable'}
            </Meta>
            <Meta>Updated {overview.spot.fetchedAt.slice(0, 16).replace('T', ' ')}</Meta>
          </>
        )}
      </OverviewPanel>

      <OverviewPanel>
        <PanelLabel>AI intelligence</PanelLabel>
        {analysis === undefined ? (
          <EmptyNote>No analysis saved for this asset.</EmptyNote>
        ) : (
          <>
            <Typography sx={{ fontFamily: 'Fraunces, Georgia, serif', lineHeight: 1.35 }}>
              {analysis.summary.length > 160
                ? `${analysis.summary.slice(0, 159).trimEnd()}…`
                : analysis.summary}
            </Typography>
            <Stack direction="row" spacing={0.75} useFlexGap sx={{ flexWrap: 'wrap' }}>
              <StatusChip tone="ai">{status ?? 'UNCERTAIN'}</StatusChip>
              {horizon ? (
                <StatusChip tone={horizon.source === 'unknown' ? 'neutral' : 'ai'}>
                  {formatHorizonKind(horizon.kind)}
                </StatusChip>
              ) : null}
            </Stack>
            {horizon ? <Meta title={horizon.reason}>{horizon.reason}</Meta> : null}
            <Meta>
              Sources {sourceCount} · Changes{' '}
              {analysis.comparison?.priceZoneChanges?.length ??
                (analysis.comparison?.biasChange ? 1 : 0)}
            </Meta>
            <Meta>Analyzed {analysis.analyzedAt.slice(0, 10)}</Meta>
          </>
        )}
      </OverviewPanel>

      <OverviewPanel>
        <PanelLabel>Your Paper trades</PanelLabel>
        <EmptyNote>
          {holdings === undefined
            ? 'Not available right now.'
            : holdings.position !== null
              ? `Position worth ${formatMoney(holdings.position.marketValue)}.`
              : 'No open position.'}
        </EmptyNote>
        {holdings !== undefined ? (
          <EmptyNote>
            {openOrders} open {openOrders === 1 ? 'order' : 'orders'}
          </EmptyNote>
        ) : null}
      </OverviewPanel>
    </OverviewGrid>
  )
}
