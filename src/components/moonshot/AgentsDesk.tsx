import type * as React from 'react'
import { Box, Stack, Typography } from '@mui/material'

import type { AgentOverview, AgentRunRow } from '../../data/moonshotAgents'
import { PlainList, Row, RowList, Tag } from './moonshot.styles'
import { formatDateTime, runStatusLabels } from './moonshotLabels'
import { RunStatusTag } from './StatusTags'

const RunLine: React.FunctionComponent<{ run: AgentRunRow }> = ({ run }) => (
  <>
    <Typography variant="body2">
      {run.task}. Started {formatDateTime(run.startedAt)}
      {run.completedAt !== undefined ? `, ended ${formatDateTime(run.completedAt)}` : ''}.
    </Typography>
    {run.result !== undefined ? <Typography variant="body2">{run.result}</Typography> : null}
    {run.errors.length > 0 ? (
      <Typography variant="body2" color="error">
        {run.errors.join(' ')}
      </Typography>
    ) : null}
  </>
)

export const AgentsDesk: React.FunctionComponent<{ agents: AgentOverview[] }> = ({ agents }) => (
  <Stack spacing={2}>
    <Typography color="text.secondary" sx={{ maxWidth: '46rem' }}>
      These are roles that Grok takes on. Grok reports every run here.
    </Typography>
    <RowList aria-label="AI agents">
      {agents.map((agent) => {
        const [last, ...earlier] = agent.runs
        return (
          <Row key={agent.id} aria-label={agent.name}>
            <Stack spacing={0.5}>
              <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, alignItems: 'baseline' }}>
                <Typography variant="h3">{agent.name}</Typography>
                {!agent.enabled ? (
                  <Tag>Disabled</Tag>
                ) : last !== undefined ? (
                  <RunStatusTag run={last} />
                ) : (
                  <Tag>No run yet</Tag>
                )}
              </Box>
              <Typography variant="body2" color="text.secondary">
                {agent.purpose}
              </Typography>
              {last !== undefined ? <RunLine run={last} /> : null}
              {earlier.length > 0 ? (
                <details>
                  <summary>Earlier runs ({earlier.length})</summary>
                  <PlainList sx={{ mt: 1 }}>
                    {earlier.slice(0, 10).map((run) => (
                      <li key={run.id}>
                        {runStatusLabels[run.status]}
                        <RunLine run={run} />
                      </li>
                    ))}
                  </PlainList>
                </details>
              ) : null}
            </Stack>
          </Row>
        )
      })}
    </RowList>
  </Stack>
)
