import type * as React from 'react'
import { Typography } from '@mui/material'

import type { AnalysisDocument } from '../../data/analysisSchemas'
import {
  deriveAnalysisStatus,
  formatHorizonKind,
  resolveAnalysisHorizon,
} from '../../data/analysisSchemas'
import { EmptyNote, Meta, SectionTitle, StatusChip, Surface, Timeline } from './workspace.styles'

export type IntelligenceHistoryProps = {
  analyses: AnalysisDocument[]
}

export const IntelligenceHistory: React.FunctionComponent<IntelligenceHistoryProps> = ({
  analyses,
}) => {
  return (
    <Surface>
      <SectionTitle>Intelligence history</SectionTitle>
      {analyses.length === 0 ? (
        <EmptyNote>No historical analyses stored for this asset.</EmptyNote>
      ) : (
        <Timeline>
          {analyses.map((analysis, index) => {
            const previous = analyses[index + 1]
            const status = deriveAnalysisStatus(analysis, previous)
            const horizon = resolveAnalysisHorizon(analysis)
            return (
              <li key={analysis.id}>
                <Meta>
                  {analysis.analyzedAt.slice(0, 10)} · {analysis.id.slice(0, 8)}
                </Meta>
                <Typography sx={{ fontFamily: 'Fraunces, Georgia, serif', fontSize: '1rem' }}>
                  {analysis.marketBias} ·{' '}
                  {analysis.summary.length > 120
                    ? `${analysis.summary.slice(0, 119).trimEnd()}…`
                    : analysis.summary}
                </Typography>
                <StatusChip tone="neutral">{status}</StatusChip>{' '}
                <StatusChip tone={horizon.source === 'unknown' ? 'neutral' : 'ai'}>
                  {formatHorizonKind(horizon.kind)}
                </StatusChip>
              </li>
            )
          })}
        </Timeline>
      )}
      <Meta sx={{ mt: 1.5 }}>Historical analyses are append-only and are never overwritten.</Meta>
    </Surface>
  )
}
