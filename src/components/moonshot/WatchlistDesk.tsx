import type * as React from 'react'
import { Alert, Box, Stack, Typography } from '@mui/material'

import type { MoonshotDecisionInput } from '../../data/moonshotApi'
import type { MoonshotProject } from '../../data/moonshotSchemas'
import { riskWarning } from '../../data/moonshotViews'
import { NameButton, Row, RowGrid, RowList } from './moonshot.styles'
import { formatDateTime } from './moonshotLabels'
import { ProjectActions } from './ProjectActions'
import { ScoreStrip } from './ScoreStrip'
import { ProjectStatusTag } from './StatusTags'

export type WatchlistDeskProps = {
  projects: MoonshotProject[]
  canDecide: boolean
  onProjectOpen: (projectId: string) => void
  onDecide: (input: MoonshotDecisionInput) => Promise<void>
}

export const WatchlistDesk: React.FunctionComponent<WatchlistDeskProps> = ({
  projects,
  canDecide,
  onProjectOpen,
  onDecide,
}) => {
  const watched = projects.filter((project) => project.watchlisted)
  if (watched.length === 0) {
    return <Typography>Your watchlist is empty. Add projects from Discovery.</Typography>
  }
  return (
    <RowList aria-label="Watchlist">
      {watched.map((project) => {
        const warning = riskWarning(project)
        return (
          <Row key={project.id} aria-label={project.name}>
            <RowGrid>
              <Stack spacing={0.75}>
                <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, alignItems: 'baseline' }}>
                  <NameButton type="button" onClick={() => onProjectOpen(project.id)}>
                    {project.name}
                  </NameButton>
                  <ProjectStatusTag status={project.status} />
                </Box>
                {warning !== null ? <Alert severity="warning">{warning}</Alert> : null}
                <Typography variant="body2">
                  {project.lastChangeSummary ?? 'No change reported since it was discovered.'}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  Watched since {formatDateTime(project.watchlistedAt)}
                  {project.watchlistedBy === 'agent' ? ', suggested by Grok' : ''}. Researched{' '}
                  {formatDateTime(project.lastResearchedAt)}. Updated{' '}
                  {formatDateTime(project.updatedAt)}.
                </Typography>
              </Stack>
              <ScoreStrip scores={project} change={project.scoreChange} />
              {canDecide ? (
                <Box sx={{ gridColumn: '1 / -1' }}>
                  <ProjectActions project={project} onDecide={onDecide} />
                </Box>
              ) : null}
            </RowGrid>
          </Row>
        )
      })}
    </RowList>
  )
}
