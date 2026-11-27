import type * as React from 'react'
import { Link, Stack, Typography } from '@mui/material'

import type { AnalysisDocument } from '../../data/analysisSchemas'
import {
  deriveAnalysisStatus,
  formatHorizonKind,
  resolveAnalysisHorizon,
} from '../../data/analysisSchemas'
import type { YoutubeVideoSummary } from '../../data/getYoutubeVideos'
import { EmptyNote, Meta, SectionTitle, StatusChip, Surface } from './workspace.styles'

export type AIIntelligenceSectionProps = {
  analysis: AnalysisDocument | undefined
  previous: AnalysisDocument | undefined
  videos: YoutubeVideoSummary[]
}

export const AIIntelligenceSection: React.FunctionComponent<AIIntelligenceSectionProps> = ({
  analysis,
  previous,
  videos,
}) => {
  if (analysis === undefined) {
    return (
      <Surface>
        <SectionTitle>AI intelligence</SectionTitle>
        <EmptyNote>No AI analysis available for this asset yet.</EmptyNote>
      </Surface>
    )
  }

  const status = deriveAnalysisStatus(analysis, previous)
  const horizon = resolveAnalysisHorizon(analysis)
  const bullish = (analysis.scenarios ?? []).filter((s) => s.direction === 'bullish')
  const bearish = (analysis.scenarios ?? []).filter((s) => s.direction === 'bearish')
  const zonesWithTf = (analysis.priceZones ?? []).filter(
    (zone) => zone.timeframe !== undefined && zone.timeframe.length > 0,
  )

  return (
    <Surface>
      <SectionTitle>AI intelligence</SectionTitle>
      <Stack spacing={2.5}>
        <Stack spacing={1}>
          <Meta>Current market thesis</Meta>
          <Typography sx={{ fontFamily: 'Fraunces, Georgia, serif', lineHeight: 1.45 }}>
            {analysis.thesis}
          </Typography>
          <Meta>
            AI interpretation · analyzed {analysis.analyzedAt.slice(0, 10)} ·{' '}
            <StatusChip tone="ai">{status}</StatusChip>{' '}
            <StatusChip tone={horizon.source === 'unknown' ? 'neutral' : 'ai'}>
              {formatHorizonKind(horizon.kind)}
            </StatusChip>
          </Meta>
          <Meta>
            Horizon ({horizon.source}): {horizon.reason}
          </Meta>
          {zonesWithTf.length > 0 ? (
            <Meta>
              Zone timeframes:{' '}
              {zonesWithTf
                .map(
                  (zone) =>
                    `${zone.kind} ${zone.timeframe}${
                      zone.low !== undefined
                        ? ` ${zone.low}${zone.high !== undefined && zone.high !== zone.low ? `–${zone.high}` : ''}`
                        : ''
                    }`,
                )
                .join('; ')}
            </Meta>
          ) : (
            <Meta>Zone timeframes unavailable on this analysis.</Meta>
          )}
          {(analysis.conditions ?? []).length > 0 ? (
            <Meta>Conditions: {(analysis.conditions ?? []).join('; ')}</Meta>
          ) : null}
        </Stack>

        <Stack spacing={1}>
          <Meta>Bullish and bearish scenarios</Meta>
          {bullish.length === 0 && bearish.length === 0 ? (
            <EmptyNote>No structured scenarios saved in this analysis.</EmptyNote>
          ) : (
            <Stack spacing={1.5}>
              {[...bullish, ...bearish].map((scenario) => (
                <Stack
                  key={`${scenario.direction}-${scenario.title}`}
                  spacing={0.5}
                  sx={{ borderLeft: 2, borderColor: 'divider', pl: 1.5 }}
                >
                  <Typography sx={{ fontFamily: 'Fraunces, Georgia, serif' }}>
                    {scenario.title}{' '}
                    <StatusChip tone={scenario.direction === 'bullish' ? 'bull' : 'bear'}>
                      {scenario.direction}
                    </StatusChip>
                  </Typography>
                  <Typography color="text.secondary" sx={{ fontSize: '0.95rem' }}>
                    {scenario.description}
                  </Typography>
                  {(scenario.conditions ?? []).length > 0 ? (
                    <Meta>Confirm: {(scenario.conditions ?? []).join('; ')}</Meta>
                  ) : null}
                  {scenario.invalidation ? <Meta>Invalidate: {scenario.invalidation}</Meta> : null}
                </Stack>
              ))}
            </Stack>
          )}
          <Meta>Scenarios are advisory interpretations, not predictions.</Meta>
        </Stack>

        <Stack spacing={1}>
          <Meta>Analyst intelligence</Meta>
          <Typography sx={{ fontSize: '0.95rem' }}>
            {analysis.analyst?.name ?? 'Unknown analyst'} ·{' '}
            {analysis.analyst?.sourceType ?? 'source'}
          </Typography>
          {videos.length === 0 ? (
            <EmptyNote>Source video metadata unavailable.</EmptyNote>
          ) : (
            videos.map((video) => (
              <div key={video.videoId}>
                <Link
                  href={`https://www.youtube.com/watch?v=${video.videoId}`}
                  target="_blank"
                  rel="noreferrer"
                  underline="hover"
                  color="inherit"
                >
                  {video.title}
                </Link>
                <Meta>{video.publishedAt.slice(0, 10)}</Meta>
              </div>
            ))
          )}
        </Stack>

        <Stack spacing={1}>
          <Meta>Changes since last analysis</Meta>
          {analysis.comparison == null ? (
            <EmptyNote>
              {previous
                ? 'No comparison narrative saved between these analyses.'
                : 'This is the first stored analysis for the asset.'}
            </EmptyNote>
          ) : (
            <>
              <Typography sx={{ fontSize: '0.95rem' }}>{analysis.comparison.narrative}</Typography>
              {analysis.comparison.biasChange ? (
                <Meta>
                  Bias {analysis.comparison.biasChange.from} → {analysis.comparison.biasChange.to}
                </Meta>
              ) : null}
              {analysis.comparison.thesisChangeSummary ? (
                <Meta>{analysis.comparison.thesisChangeSummary}</Meta>
              ) : null}
            </>
          )}
        </Stack>
      </Stack>
    </Surface>
  )
}
