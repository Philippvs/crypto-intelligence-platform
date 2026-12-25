import type * as React from 'react'
import { Alert, Box, Button, Link, Stack, Typography } from '@mui/material'

import type { MoonshotDecisionInput, MoonshotProjectDetails } from '../../data/moonshotApi'
import { groupStatements, keyTopics, riskWarning, safeHref } from '../../data/moonshotViews'
import { FactGrid, Panel, PlainList, StatementItem, TwoColumns } from './moonshot.styles'
import {
  evidenceStatusLabels,
  formatDateTime,
  projectPhaseLabels,
  readable,
} from './moonshotLabels'
import { ProjectActions } from './ProjectActions'
import { ProposalList } from './ProposalList'
import { ResearchRunList } from './ResearchRunList'
import { ScoreBreakdown, ScoreHistory } from './ScoreBreakdown'
import { ScoreStrip } from './ScoreStrip'
import { StatementList } from './StatementList'
import { ProjectStatusTag } from './StatusTags'
import { TokenPanel } from './TokenPanel'

export type ProjectDetailsProps = {
  details: MoonshotProjectDetails
  canDecide: boolean
  onDecide: (input: MoonshotDecisionInput) => Promise<void>
  onBack: () => void
  onResearchOpen: (runId: string) => void
  onProjectOpen: (projectId: string) => void
}

const Section: React.FunctionComponent<{ title: string; children: React.ReactNode }> = ({
  title,
  children,
}) => (
  <Stack spacing={1.5} component="section">
    <Typography variant="h2">{title}</Typography>
    {children}
  </Stack>
)

export const ProjectDetails: React.FunctionComponent<ProjectDetailsProps> = ({
  details,
  canDecide,
  onDecide,
  onBack,
  onResearchOpen,
  onProjectOpen,
}) => {
  const { project, tokens, sources, scores, researchRuns, proposals, decisions } = details
  const groups = groupStatements(details.observations, details.findings)
  const warning = riskWarning(project)
  const links = [
    ['Website', project.website],
    ['GitHub', project.githubUrl],
    ['Documentation', project.docsUrl],
    ...project.socialUrls.map((url) => ['Official account', url] as const),
  ].filter((row): row is [string, string] => row[1] !== undefined)

  return (
    <Stack spacing={4}>
      <Stack spacing={1.5}>
        <Button type="button" onClick={onBack} sx={{ alignSelf: 'start', px: 0 }}>
          Back to Discovery
        </Button>
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.5, alignItems: 'baseline' }}>
          <Typography variant="h1" component="h2">
            {project.name}
          </Typography>
          {tokens[0]?.symbol !== undefined ? <Typography>{tokens[0].symbol}</Typography> : null}
          <ProjectStatusTag status={project.status} />
        </Box>
        <Typography sx={{ maxWidth: '46rem' }}>{project.description}</Typography>
        {project.statusReason !== undefined ? (
          <Typography variant="body2" color="text.secondary">
            {project.statusReason}
          </Typography>
        ) : null}
        {warning !== null ? <Alert severity="warning">{warning}</Alert> : null}
        {canDecide ? <ProjectActions project={project} onDecide={onDecide} /> : null}
        <FactGrid>
          <div>
            <dt>Phase</dt>
            <dd>{projectPhaseLabels[project.projectPhase]}</dd>
          </div>
          <div>
            <dt>Blockchain</dt>
            <dd>{project.chains.map(readable).join(', ') || 'Not known'}</dd>
          </div>
          <div>
            <dt>Narrative</dt>
            <dd>{project.narratives.map(readable).join(', ')}</dd>
          </div>
          <div>
            <dt>Discovered</dt>
            <dd>{formatDateTime(project.createdAt)}</dd>
          </div>
          <div>
            <dt>Last updated</dt>
            <dd>{formatDateTime(project.updatedAt)}</dd>
          </div>
          <div>
            <dt>Last researched</dt>
            <dd>{formatDateTime(project.lastResearchedAt)}</dd>
          </div>
          {links.map(([label, url]) => (
            <div key={url}>
              <dt>{label}</dt>
              <dd>
                <Link href={safeHref(url)} target="_blank" rel="noopener noreferrer nofollow">
                  {url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')}
                </Link>
              </dd>
            </div>
          ))}
        </FactGrid>
      </Stack>

      <Section title="Scores">
        <Panel>
          <Stack spacing={1.5}>
            <ScoreStrip scores={project} change={project.scoreChange} />
            {scores[0] === undefined ? (
              <Typography variant="body2">Grok has not rated this project yet.</Typography>
            ) : (
              <>
                <Typography variant="body2" color="text.secondary">
                  Rated {formatDateTime(scores[0].createdAt)} with{' '}
                  {Math.round(scores[0].dataCoverage * 100)}% of the data.
                </Typography>
                <ScoreBreakdown score={scores[0]} />
              </>
            )}
            {scores.length > 1 ? <ScoreHistory scores={scores} /> : null}
          </Stack>
        </Panel>
      </Section>

      <Section title="Tokens">
        {tokens.length === 0 ? (
          <Typography>No token is known.</Typography>
        ) : (
          tokens.map((token) => <TokenPanel key={token.id} token={token} />)
        )}
      </Section>

      <Section title="Key topics">
        <Panel>
          <FactGrid>
            {keyTopics(groups).map(({ label, latest }) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{latest?.statement ?? 'No data'}</dd>
              </div>
            ))}
          </FactGrid>
        </Panel>
      </Section>

      <Section title="Statements">
        <TwoColumns>
          <Panel>
            <StatementList
              title="In favour"
              statements={groups.positive}
              sources={sources}
              emptyText="None recorded."
            />
          </Panel>
          <Panel>
            <StatementList
              title="Against"
              statements={groups.negative}
              sources={sources}
              emptyText="None recorded. This does not mean that there are no risks."
            />
          </Panel>
          <Panel>
            <StatementList
              title="Neutral"
              statements={groups.neutral}
              sources={sources}
              emptyText="None recorded."
            />
          </Panel>
          <Panel>
            <StatementList
              title="Open questions"
              statements={groups.openQuestions}
              sources={sources}
              emptyText="None recorded."
            />
          </Panel>
        </TwoColumns>
      </Section>

      <Section title="Research">
        <ResearchRunList
          runs={researchRuns}
          emptyText="No research yet."
          onResearchOpen={onResearchOpen}
        />
      </Section>

      {proposals.length > 0 ? (
        <Section title="Proposals">
          <ProposalList
            proposals={proposals}
            canDecide={canDecide}
            onDecide={onDecide}
            onProjectOpen={onProjectOpen}
            onResearchOpen={onResearchOpen}
          />
        </Section>
      ) : null}

      <Section title="Decisions">
        {decisions.length === 0 ? (
          <Typography>No decision yet.</Typography>
        ) : (
          <PlainList>
            {decisions.map((decision) => (
              <li key={decision.id}>
                {formatDateTime(decision.decidedAt)}: {readable(decision.kind)}
                {decision.actor.type === 'agent' ? ' by Grok' : ''}
                {decision.reason !== undefined ? `. ${decision.reason}` : ''}
              </li>
            ))}
          </PlainList>
        )}
      </Section>

      <Section title="Sources">
        <Panel>
          {sources.length === 0 ? (
            <Typography>No sources saved.</Typography>
          ) : (
            <Box component="ul" sx={{ m: 0, p: 0 }}>
              {sources.map((source) => (
                <StatementItem key={source.id}>
                  <Link
                    href={safeHref(source.url)}
                    target="_blank"
                    rel="noopener noreferrer nofollow"
                  >
                    {source.title ?? source.url}
                  </Link>
                  <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                    {readable(source.type)}, {evidenceStatusLabels[source.evidenceStatus]}, saved{' '}
                    {formatDateTime(source.createdAt)}
                    {source.publishedAt !== undefined
                      ? `, published ${formatDateTime(source.publishedAt)}`
                      : ''}
                  </Typography>
                  <Typography variant="body2">
                    {source.evidenceExcerpt ?? source.dataReference}
                  </Typography>
                </StatementItem>
              ))}
            </Box>
          )}
        </Panel>
      </Section>
    </Stack>
  )
}
