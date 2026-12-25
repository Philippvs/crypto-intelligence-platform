import type * as React from 'react'
import {
  Alert,
  Box,
  Button,
  Checkbox,
  FormControlLabel,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from '@mui/material'

import type { MoonshotDecisionInput } from '../../data/moonshotApi'
import {
  projectPhases,
  projectStatuses,
  type DiscoveryRun,
  type MoonshotProject,
} from '../../data/moonshotSchemas'
import {
  filterOptions,
  filterProjects,
  groupByTradability,
  MAX_COMPARED,
  riskWarning,
  toggleCompared,
  type DiscoveryFilter,
} from '../../data/moonshotViews'
import { CompareTable } from './CompareTable'
import { DiscoveryRunSummary } from './DiscoveryRunSummary'
import { NameButton, Row, RowGrid, RowList, Tag } from './moonshot.styles'
import { formatDateTime, projectPhaseLabels, projectStatusLabels, readable } from './moonshotLabels'
import { ProjectActions } from './ProjectActions'
import { ScoreStrip } from './ScoreStrip'
import { ProjectStatusTag } from './StatusTags'

export type DiscoveryDeskProps = {
  projects: MoonshotProject[]
  latestRun: DiscoveryRun | null
  filter: DiscoveryFilter
  compared: string[]
  canDecide: boolean
  onFilterChange: (filter: DiscoveryFilter) => void
  onComparedChange: (projectIds: string[]) => void
  onProjectOpen: (projectId: string) => void
  onDecide: (input: MoonshotDecisionInput) => Promise<void>
}

const FilterField: React.FunctionComponent<{
  label: string
  value: string | undefined
  options: ReadonlyArray<{ value: string; label: string }>
  emptyLabel: string
  onChange: (value: string | undefined) => void
}> = ({ label, value, options, emptyLabel, onChange }) => (
  <TextField
    select
    size="small"
    label={label}
    value={options.some((option) => option.value === value) ? value : ''}
    onChange={(event) => onChange(event.target.value === '' ? undefined : event.target.value)}
    slotProps={{ inputLabel: { shrink: true }, select: { displayEmpty: true } }}
    sx={{ minWidth: { xs: 'calc(50% - 6px)', sm: 160 } }}
  >
    <MenuItem value="">{emptyLabel}</MenuItem>
    {options.map((option) => (
      <MenuItem key={option.value} value={option.value}>
        {option.label}
      </MenuItem>
    ))}
  </TextField>
)

const ProjectGroup: React.FunctionComponent<{
  title: string
  label: string
  note: string
  projects: MoonshotProject[]
  renderRow: (project: MoonshotProject) => React.ReactElement
}> = ({ title, label, note, projects, renderRow }) =>
  projects.length === 0 ? null : (
    <Box>
      <Typography variant="h2">{title}</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
        {note}
      </Typography>
      <RowList aria-label={label}>{projects.map(renderRow)}</RowList>
    </Box>
  )

export const DiscoveryDesk: React.FunctionComponent<DiscoveryDeskProps> = ({
  projects,
  latestRun,
  filter,
  compared,
  canDecide,
  onFilterChange,
  onComparedChange,
  onProjectOpen,
  onDecide,
}) => {
  const visible = filterProjects(projects, filter)
  const { narratives, chains } = filterOptions(projects)
  const newIds = new Set(latestRun?.discoveredProjectIds)
  const comparedProjects = compared.flatMap(
    (id) => projects.find((project) => project.id === id) ?? [],
  )
  const toOptions = (values: readonly string[]) =>
    values.map((value) => ({ value, label: readable(value) }))

  const { tradable, notTradable } = groupByTradability(visible)
  const renderRow = (project: MoonshotProject): React.ReactElement => {
    const warning = riskWarning(project)
    const selected = compared.includes(project.id)
    return (
      <Row key={project.id} aria-label={project.name}>
        <RowGrid>
          <Stack spacing={0.75}>
            <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, alignItems: 'baseline' }}>
              <NameButton type="button" onClick={() => onProjectOpen(project.id)}>
                {project.name}
              </NameButton>
              <ProjectStatusTag status={project.status} />
              {newIds.has(project.id) ? <Tag tone="good">New</Tag> : null}
            </Box>
            <Typography variant="body2" color="text.secondary">
              {[
                projectPhaseLabels[project.projectPhase],
                project.chains.length === 0
                  ? 'Blockchain not known'
                  : project.chains.map(readable).join(', '),
                project.narratives.map(readable).join(', '),
              ].join(' / ')}
            </Typography>
            <Typography variant="body2">{project.description}</Typography>
            {project.lastChangeSummary !== undefined ? (
              <Typography variant="body2">Latest change: {project.lastChangeSummary}</Typography>
            ) : null}
            {warning !== null ? (
              <Typography variant="body2" color="error">
                {warning}
              </Typography>
            ) : null}
            <Typography variant="caption" color="text.secondary">
              Updated {formatDateTime(project.updatedAt)}
            </Typography>
          </Stack>
          <Stack spacing={1}>
            <ScoreStrip scores={project} change={project.scoreChange} />
            <FormControlLabel
              control={
                <Checkbox
                  size="small"
                  checked={selected}
                  disabled={!selected && compared.length >= MAX_COMPARED}
                  onChange={() => onComparedChange(toggleCompared(compared, project.id))}
                />
              }
              label="Compare"
            />
          </Stack>
          {canDecide ? (
            <Box sx={{ gridColumn: '1 / -1' }}>
              <ProjectActions project={project} onDecide={onDecide} />
            </Box>
          ) : null}
        </RowGrid>
      </Row>
    )
  }

  return (
    <Stack spacing={2.5}>
      <DiscoveryRunSummary run={latestRun} />
      {!canDecide ? (
        <Alert severity="info">
          You can read everything here. Decisions need an account with the role “admin”.
        </Alert>
      ) : null}
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.5 }}>
        <FilterField
          label="Status"
          value={filter.status}
          emptyLabel="All open"
          options={projectStatuses.map((value) => ({ value, label: projectStatusLabels[value] }))}
          onChange={(value) =>
            onFilterChange({ ...filter, status: projectStatuses.find((row) => row === value) })
          }
        />
        <FilterField
          label="Narrative"
          value={filter.narrative}
          emptyLabel="All"
          options={toOptions(narratives)}
          onChange={(narrative) => onFilterChange({ ...filter, narrative })}
        />
        <FilterField
          label="Blockchain"
          value={filter.chain}
          emptyLabel="All"
          options={toOptions(chains)}
          onChange={(chain) => onFilterChange({ ...filter, chain })}
        />
        <FilterField
          label="Phase"
          value={filter.phase}
          emptyLabel="All"
          options={projectPhases.map((value) => ({ value, label: projectPhaseLabels[value] }))}
          onChange={(value) =>
            onFilterChange({ ...filter, phase: projectPhases.find((row) => row === value) })
          }
        />
      </Box>
      {comparedProjects.length > 0 ? (
        <CompareTable
          projects={comparedProjects}
          onProjectOpen={onProjectOpen}
          onClear={() => onComparedChange([])}
        />
      ) : null}
      {projects.length === 0 ? (
        <Typography>
          No projects yet. They appear here after the first Grok discovery run.
        </Typography>
      ) : visible.length === 0 ? (
        <Box>
          <Typography>No project matches these filters.</Typography>
          <Button type="button" onClick={() => onFilterChange({})} sx={{ px: 0 }}>
            Clear filters
          </Button>
        </Box>
      ) : (
        <>
          <ProjectGroup
            title="Tradable now"
            label="Projects tradable now"
            note="Sorted by investment score."
            projects={tradable}
            renderRow={renderRow}
          />
          {tradable.length === 0 ? (
            <Typography>No project with a tradable coin here yet.</Typography>
          ) : null}
          {notTradable.length > 0 ? (
            <details open={filter.phase !== undefined}>
              <summary>Not tradable yet ({notTradable.length})</summary>
              <Typography variant="body2" color="text.secondary" sx={{ my: 1 }}>
                These cannot be bought. Grok no longer looks for such projects.
              </Typography>
              <RowList aria-label="Projects without a tradable token">
                {notTradable.map(renderRow)}
              </RowList>
            </details>
          ) : null}
        </>
      )}
    </Stack>
  )
}
