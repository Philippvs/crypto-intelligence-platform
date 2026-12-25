import type * as React from 'react'

import { isStalled } from '../../data/moonshotViews'
import type { Classification, ProjectStatus, RunStatus } from '../../data/moonshotSchemas'
import { Tag, type Tone } from './moonshot.styles'
import { classificationLabels, projectStatusLabels, runStatusLabels } from './moonshotLabels'

const projectTones: Readonly<Record<ProjectStatus, Tone>> = {
  DISCOVERED: 'neutral',
  PENDING_REVIEW: 'warn',
  RESEARCH: 'info',
  WATCHLIST: 'info',
  HIGH_PRIORITY: 'good',
  RISK_ALERT: 'bad',
  REJECTED: 'neutral',
  ARCHIVED: 'neutral',
}

export const ProjectStatusTag: React.FunctionComponent<{ status: ProjectStatus }> = ({
  status,
}) => <Tag tone={projectTones[status]}>{projectStatusLabels[status]}</Tag>

const runTones: Readonly<Record<RunStatus, Tone>> = {
  PENDING: 'neutral',
  RUNNING: 'info',
  COMPLETED: 'good',
  PARTIAL: 'warn',
  FAILED: 'bad',
}

export const RunStatusTag: React.FunctionComponent<{
  run: { status: RunStatus; lastActivityAt: string }
}> = ({ run }) =>
  isStalled(run, new Date()) ? (
    <Tag tone="warn">No activity for 3 hours</Tag>
  ) : (
    <Tag tone={runTones[run.status]}>{runStatusLabels[run.status]}</Tag>
  )

const classificationTones: Readonly<Record<Classification, Tone>> = {
  FACT: 'good',
  PROJECT_CLAIM: 'info',
  EXTERNAL_OBSERVATION: 'neutral',
  INTERPRETATION: 'warn',
  HYPOTHESIS: 'bad',
}

export const ClassificationTag: React.FunctionComponent<{ classification: Classification }> = ({
  classification,
}) => <Tag tone={classificationTones[classification]}>{classificationLabels[classification]}</Tag>
