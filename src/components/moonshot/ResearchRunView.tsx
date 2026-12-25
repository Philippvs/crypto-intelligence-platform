import type * as React from 'react'
import { Alert, Box, Button, Stack, Typography } from '@mui/material'

import type { MoonshotDecisionInput, ResearchRunDetails } from '../../data/moonshotApi'
import type { ResearchReport } from '../../data/moonshotSchemas'
import { groupStatements } from '../../data/moonshotViews'
import { FactGrid, Panel, PlainList, Tag, TwoColumns } from './moonshot.styles'
import { formatDateTime, outcomeLabels, readable } from './moonshotLabels'
import { ProposalList } from './ProposalList'
import { ScoreStrip } from './ScoreStrip'
import { StatementList } from './StatementList'
import { RunStatusTag } from './StatusTags'

export type ResearchRunViewProps = {
  details: ResearchRunDetails
  canDecide: boolean
  onDecide: (input: MoonshotDecisionInput) => Promise<void>
  onBack: () => void
  onProjectOpen: (projectId: string) => void
  onResearchOpen: (runId: string) => void
}

const verdictQuestions: ReadonlyArray<[keyof ResearchReport['verdicts'], string]> = [
  ['goodProject', 'Good project?'],
  ['goodToken', 'Good token?'],
  ['goodEntryPrice', 'Good entry price?'],
  ['goodTradingOpportunity', 'Good trade?'],
  ['sufficientLiquidity', 'Enough liquidity?'],
  ['acceptableRisk', 'Acceptable risk?'],
]
const verdictLabels = { YES: 'Yes', NO: 'No', UNKNOWN: 'Not known' } as const

const TextList: React.FunctionComponent<{ title: string; items: string[] }> = ({
  title,
  items,
}) => (
  <Box>
    <Typography variant="h3">{title}</Typography>
    {items.length === 0 ? (
      <Typography variant="body2">None recorded.</Typography>
    ) : (
      <PlainList>
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </PlainList>
    )}
  </Box>
)

export const ResearchRunView: React.FunctionComponent<ResearchRunViewProps> = ({
  details,
  canDecide,
  onDecide,
  onBack,
  onProjectOpen,
  onResearchOpen,
}) => {
  const { run, findings, sources, reports, scores, proposals } = details
  const report = reports[0]
  const groups = groupStatements([], findings)
  return (
    <Stack spacing={3}>
      <Stack spacing={1.5}>
        <Button type="button" onClick={onBack} sx={{ alignSelf: 'start', px: 0 }}>
          Back to Research
        </Button>
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.5, alignItems: 'baseline' }}>
          <Typography variant="h1" component="h2">
            Research on {run.projectName}
          </Typography>
          <RunStatusTag run={run} />
          {run.outcome !== undefined ? <Tag>{outcomeLabels[run.outcome]}</Tag> : null}
        </Box>
        <Button
          type="button"
          variant="outlined"
          onClick={() => onProjectOpen(run.projectId)}
          sx={{ alignSelf: 'start' }}
        >
          Open project
        </Button>
        {run.focus !== undefined ? <Typography>Your question: {run.focus}</Typography> : null}
        {run.status === 'PENDING' ? (
          <Alert severity="info">Grok has not started yet. {run.dispatch?.detail ?? ''}</Alert>
        ) : null}
        {run.status === 'PARTIAL' ? (
          <Alert severity="warning">
            This research is not complete.
            {run.uncoveredCategories.length > 0
              ? ` No findings about: ${run.uncoveredCategories.map(readable).join(', ')}.`
              : ''}
            {run.sourcesFailed.length > 0
              ? ` Failed sources: ${run.sourcesFailed.join(', ')}.`
              : ''}
          </Alert>
        ) : null}
        {run.errors.length > 0 ? <Alert severity="error">{run.errors.join(' ')}</Alert> : null}
        <FactGrid>
          <div>
            <dt>Agent</dt>
            <dd>Research Agent, attempt {run.attempt}</dd>
          </div>
          <div>
            <dt>Approved</dt>
            <dd>{formatDateTime(run.requestedAt)}</dd>
          </div>
          <div>
            <dt>Started</dt>
            <dd>{run.startedAt === undefined ? 'Not yet' : formatDateTime(run.startedAt)}</dd>
          </div>
          <div>
            <dt>Ended</dt>
            <dd>{run.completedAt === undefined ? 'Not yet' : formatDateTime(run.completedAt)}</dd>
          </div>
          <div>
            <dt>Sources searched</dt>
            <dd>{run.sourcesQueried.join(', ') || 'Not reported yet'}</dd>
          </div>
        </FactGrid>
      </Stack>

      {report !== undefined ? (
        <Panel>
          <Stack spacing={2}>
            <Box>
              <Typography variant="h2">Investment thesis</Typography>
              <Typography variant="caption" color="text.secondary">
                Version {report.version}, {formatDateTime(report.createdAt)}
              </Typography>
              <Typography sx={{ whiteSpace: 'pre-line' }}>{report.investmentThesis}</Typography>
            </Box>
            <Typography>{report.outcomeReason}</Typography>
            <FactGrid>
              {verdictQuestions.map(([key, question]) => (
                <div key={key}>
                  <dt>{question}</dt>
                  <dd>{verdictLabels[report.verdicts[key]]}</dd>
                </div>
              ))}
            </FactGrid>
            <Box>
              <Typography variant="h2">Risks</Typography>
              <Typography sx={{ whiteSpace: 'pre-line' }}>{report.riskSummary}</Typography>
            </Box>
            <TwoColumns>
              <TextList title="Opportunities" items={report.opportunities} />
              <TextList title="Single risks" items={report.risks} />
              <TextList title="Open questions" items={report.openQuestions} />
              <TextList title="Missing information" items={run.missingInformation} />
            </TwoColumns>
          </Stack>
        </Panel>
      ) : (
        <Typography>There is no report yet.</Typography>
      )}

      {scores[0] !== undefined ? (
        <Panel>
          <Typography variant="h2" sx={{ mb: 1 }}>
            Scores of this research
          </Typography>
          <ScoreStrip scores={scores[0]} />
        </Panel>
      ) : null}

      {proposals.length > 0 ? (
        <ProposalList
          proposals={proposals}
          canDecide={canDecide}
          onDecide={onDecide}
          onProjectOpen={onProjectOpen}
          onResearchOpen={onResearchOpen}
        />
      ) : null}

      <TwoColumns>
        <Panel>
          <StatementList
            title="Findings in favour"
            statements={groups.positive}
            sources={sources}
            emptyText="None recorded."
          />
        </Panel>
        <Panel>
          <StatementList
            title="Findings against"
            statements={groups.negative}
            sources={sources}
            emptyText="None recorded."
          />
        </Panel>
        <Panel>
          <StatementList
            title="Neutral findings"
            statements={groups.neutral}
            sources={sources}
            emptyText="None recorded."
          />
        </Panel>
      </TwoColumns>
    </Stack>
  )
}
