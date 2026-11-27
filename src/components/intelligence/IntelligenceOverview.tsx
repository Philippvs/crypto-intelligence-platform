import type * as React from 'react'
import { Stack, Typography } from '@mui/material'

import type { AnalysisDocument } from '../../data/analysisSchemas'
import {
  deriveAnalysisStatus,
  formatHorizonKind,
  resolveAnalysisHorizon,
} from '../../data/analysisSchemas'
import type { MarketOverview } from '../../data/marketSchemas'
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
}

function structureLabel(value: string): string {
  return value.replaceAll('_', ' ')
}

export const IntelligenceOverview: React.FunctionComponent<IntelligenceOverviewProps> = ({
  overview,
  analysis,
  previous,
  sourceCount,
}) => {
  const status = analysis ? deriveAnalysisStatus(analysis, previous) : null
  const horizon = analysis ? resolveAnalysisHorizon(analysis) : null
  const support = overview?.summary.nearestSupport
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
        <PanelLabel>Portfolio decision support</PanelLabel>
        <EmptyNote>
          Exchange portfolio integration is not connected. Allocation, open orders and exposure are
          unavailable.
        </EmptyNote>
        <Meta>No automatic trading. Advisory only when portfolio data exists.</Meta>
      </OverviewPanel>
    </OverviewGrid>
  )
}
