import type * as React from 'react'
import { Stack, Typography } from '@mui/material'

import type { AnalysisDocument } from '../../data/analysisSchemas'
import type { MarketOverview } from '../../data/marketSchemas'
import { formatZoneRange } from './zoneChartMath'
import { EmptyNote, Meta, SectionTitle, StatusChip, Surface } from './workspace.styles'

export type CrossDomainInsightsProps = {
  overview: MarketOverview | undefined
  analysis: AnalysisDocument | undefined
}

export const CrossDomainInsights: React.FunctionComponent<CrossDomainInsightsProps> = ({
  overview,
  analysis,
}) => {
  const insights: Array<{ title: string; body: string; severity: 'warn' | 'neutral' | 'ai' }> = []

  if (overview && analysis) {
    const daily = overview.trends.find((t) => t.timeframe === '1d')
    const support = overview.summary.nearestSupport
    if (daily && (daily.bias === 'bearish' || analysis.marketBias === 'bearish')) {
      insights.push({
        title: 'Market + AI alignment',
        severity: analysis.marketBias === 'bearish' && daily.bias === 'bearish' ? 'warn' : 'ai',
        body: `Daily trend is ${daily.bias} (${daily.structure.replaceAll('_', ' ')}); latest AI bias is ${analysis.marketBias}. ${
          support
            ? `Nearest support ${formatZoneRange(support.zone.low, support.zone.high)}.`
            : 'Nearest support unavailable.'
        } Portfolio impact cannot be assessed without holdings data.`,
      })
    }
  }

  return (
    <Surface>
      <SectionTitle>Cross-domain insights</SectionTitle>
      {insights.length === 0 ? (
        <EmptyNote>
          No combined insight can be formed yet. Insights appear only when market structure and AI
          analysis both support a conclusion. Portfolio-backed insights require exchange data.
        </EmptyNote>
      ) : (
        <Stack spacing={1.5}>
          {insights.map((insight) => (
            <Stack
              key={insight.title}
              spacing={0.5}
              sx={{ borderLeft: 2, borderColor: 'divider', pl: 1.5 }}
            >
              <Typography sx={{ fontFamily: 'Fraunces, Georgia, serif' }}>
                {insight.title} <StatusChip tone={insight.severity}>{insight.severity}</StatusChip>
              </Typography>
              <Typography color="text.secondary" sx={{ fontSize: '0.95rem' }}>
                {insight.body}
              </Typography>
              <Meta>Advisory only · generated from available market + AI fields</Meta>
            </Stack>
          ))}
        </Stack>
      )}
    </Surface>
  )
}
