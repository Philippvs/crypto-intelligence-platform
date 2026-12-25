import type * as React from 'react'
import { Box, Link, Typography } from '@mui/material'

import type { MoonshotSource } from '../../data/moonshotSchemas'
import { safeHref, type Statement } from '../../data/moonshotViews'
import { StatementItem } from './moonshot.styles'
import { evidenceStatusLabels, formatDateTime, readable } from './moonshotLabels'
import { ClassificationTag } from './StatusTags'

export type StatementListProps = {
  title: string
  statements: Statement[]
  sources: MoonshotSource[]
  emptyText: string
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

export const StatementList: React.FunctionComponent<StatementListProps> = ({
  title,
  statements,
  sources,
  emptyText,
}) => {
  const sourceById = new Map(sources.map((source) => [source.id, source]))
  return (
    <Box>
      <Typography variant="h3">{title}</Typography>
      {statements.length === 0 ? (
        <Typography variant="body2" color="text.secondary">
          {emptyText}
        </Typography>
      ) : (
        <Box component="ul" sx={{ m: 0, mt: 1, p: 0 }}>
          {statements.map((row) => (
            <StatementItem key={row.id}>
              <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, alignItems: 'baseline' }}>
                <ClassificationTag classification={row.classification} />
                <Typography variant="caption" color="text.secondary">
                  {readable(row.topic)}, {formatDateTime(row.at)}
                </Typography>
              </Box>
              <Typography variant="body2" sx={{ mt: 0.5 }}>
                {row.statement}
              </Typography>
              {row.sourceIds.map((id) => {
                const source = sourceById.get(id)
                if (source === undefined) return null
                return (
                  <Typography key={id} variant="caption" sx={{ display: 'block' }}>
                    <Link
                      href={safeHref(source.url)}
                      target="_blank"
                      rel="noopener noreferrer nofollow"
                    >
                      {source.title ?? hostOf(source.url)}
                    </Link>{' '}
                    ({evidenceStatusLabels[source.evidenceStatus].toLowerCase()})
                  </Typography>
                )
              })}
            </StatementItem>
          ))}
        </Box>
      )}
    </Box>
  )
}
