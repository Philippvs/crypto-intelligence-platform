import type * as React from 'react'
import { Alert, Box, Stack, Typography } from '@mui/material'

import type { DiscoveryRun } from '../../data/moonshotSchemas'
import { Panel, PlainList } from './moonshot.styles'
import { countOf, formatDateTime, readable } from './moonshotLabels'
import { RunStatusTag } from './StatusTags'

export type DiscoveryRunSummaryProps = { run: DiscoveryRun | null }

export const DiscoveryRunSummary: React.FunctionComponent<DiscoveryRunSummaryProps> = ({ run }) => {
  if (run === null) return null
  const report = run.report
  return (
    <Panel aria-label="Latest discovery run">
      <Stack spacing={1}>
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, alignItems: 'baseline' }}>
          <Typography variant="h2">Latest discovery run</Typography>
          <RunStatusTag run={run} />
        </Box>
        <Typography variant="body2" color="text.secondary">
          Started {formatDateTime(run.startedAt)}. {run.projectsDiscovered} new,{' '}
          {run.projectsUpdated} updated, {countOf(run.sourceCount, 'source')} saved.
        </Typography>
        {run.summary !== undefined ? <Typography>{run.summary}</Typography> : null}
        {run.errors.length > 0 ? (
          <Alert severity={run.status === 'FAILED' ? 'error' : 'warning'}>
            {run.errors.join(' ')}
          </Alert>
        ) : null}
        {run.sourcesFailed.length > 0 ? (
          <Typography variant="body2">Failed sources: {run.sourcesFailed.join(', ')}</Typography>
        ) : null}
        {run.sourcesUnavailable.length > 0 ? (
          <Typography variant="body2" color="text.secondary">
            Not available to Grok: {run.sourcesUnavailable.join(', ')}
          </Typography>
        ) : null}
        {report !== undefined ? (
          <details>
            <summary>Full report</summary>
            <Stack spacing={1.5} sx={{ mt: 1.5 }}>
              <ReportList
                title="Narratives"
                items={report.narratives.map((row) => `${readable(row.narrative)}: ${row.note}`)}
              />
              <ReportList title="Critical risks" items={report.criticalRisks} />
              <ReportList title="Missing data" items={report.missingData} />
              {report.screenedOut !== undefined ? (
                <ReportList
                  title="Checked but not saved"
                  items={report.screenedOut.map((row) => `${row.name}: ${row.reason}`)}
                />
              ) : null}
            </Stack>
          </details>
        ) : null}
      </Stack>
    </Panel>
  )
}

const ReportList: React.FunctionComponent<{ title: string; items: string[] }> = ({
  title,
  items,
}) => (
  <Box>
    <Typography variant="h3">{title}</Typography>
    {items.length === 0 ? (
      <Typography variant="body2">None reported.</Typography>
    ) : (
      <PlainList>
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </PlainList>
    )}
  </Box>
)
