import type * as React from 'react'
import { Box, LinearProgress, Stack, Typography } from '@mui/material'

import type { ResearchRun } from '../../data/moonshotSchemas'
import { researchProgress } from '../../data/moonshotViews'
import { NameButton, Row, RowList, Tag } from './moonshot.styles'
import { countOf, formatDateTime, outcomeLabels } from './moonshotLabels'
import { RunStatusTag } from './StatusTags'

export type ResearchRunListProps = {
  runs: ResearchRun[]
  emptyText: string
  onResearchOpen: (runId: string) => void
}

export const ResearchRunList: React.FunctionComponent<ResearchRunListProps> = ({
  runs,
  emptyText,
  onResearchOpen,
}) => {
  if (runs.length === 0) return <Typography>{emptyText}</Typography>
  return (
    <RowList aria-label="Research runs">
      {runs.map((run) => {
        const progress = researchProgress(run)
        return (
          <Row key={run.id}>
            <Stack spacing={0.75}>
              <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, alignItems: 'baseline' }}>
                <NameButton type="button" onClick={() => onResearchOpen(run.id)}>
                  {run.projectName}
                </NameButton>
                <RunStatusTag run={run} />
                {run.outcome !== undefined ? <Tag>{outcomeLabels[run.outcome]}</Tag> : null}
              </Box>
              <Typography variant="body2" color="text.secondary">
                Research Agent, attempt {run.attempt}.{' '}
                {run.startedAt === undefined
                  ? `Approved ${formatDateTime(run.requestedAt)}`
                  : `Started ${formatDateTime(run.startedAt)}`}
                . {countOf(run.findingsCount, 'finding')}, {countOf(run.sourceCount, 'source')}.
              </Typography>
              {run.status === 'RUNNING' ? (
                <Box sx={{ display: 'flex', gap: 1.5, alignItems: 'center', maxWidth: 360 }}>
                  <LinearProgress
                    variant="determinate"
                    value={progress}
                    aria-label={`Research progress for ${run.projectName}`}
                    sx={{ flex: 1 }}
                  />
                  <Typography variant="caption">{progress}% of topics</Typography>
                </Box>
              ) : null}
              {run.status === 'PENDING' && run.dispatch !== undefined ? (
                <Typography variant="body2">{run.dispatch.detail}</Typography>
              ) : null}
              {run.errors.length > 0 ? (
                <Typography variant="body2" color="error">
                  {run.errors.join(' ')}
                </Typography>
              ) : null}
            </Stack>
          </Row>
        )
      })}
    </RowList>
  )
}
