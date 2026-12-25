import type * as React from 'react'
import { Box, Typography } from '@mui/material'

import type { MoonshotActivity } from '../../data/moonshotSchemas'
import { NameButton, Row, RowList, Tag } from './moonshot.styles'
import { formatDateTime } from './moonshotLabels'

export type ActivityLogProps = {
  entries: MoonshotActivity[]
  onProjectOpen: (projectId: string) => void
}

const actorLabels = { agent: 'Grok', user: 'User', system: 'App' } as const

export const ActivityLog: React.FunctionComponent<ActivityLogProps> = ({
  entries,
  onProjectOpen,
}) => {
  if (entries.length === 0) return <Typography>Nothing has happened yet.</Typography>
  return (
    <RowList aria-label="Activity">
      {entries.map((entry) => {
        const { projectId } = entry
        return (
          <Row key={entry.id}>
            <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, alignItems: 'baseline' }}>
              <Tag tone={entry.actor.type === 'user' ? 'info' : 'neutral'}>
                {actorLabels[entry.actor.type]}
                {entry.actor.via === 'chatgpt' ? ' through ChatGPT' : ''}
              </Tag>
              <Typography variant="caption" color="text.secondary">
                {formatDateTime(entry.at)}
              </Typography>
            </Box>
            {projectId === undefined ? (
              <Typography variant="body2">{entry.summary}</Typography>
            ) : (
              <NameButton
                type="button"
                onClick={() => onProjectOpen(projectId)}
                sx={{ font: 'inherit' }}
              >
                {entry.summary}
              </NameButton>
            )}
          </Row>
        )
      })}
    </RowList>
  )
}
