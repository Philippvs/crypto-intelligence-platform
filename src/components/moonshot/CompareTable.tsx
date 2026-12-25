import type * as React from 'react'
import {
  Box,
  Button,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material'

import type { MoonshotProject } from '../../data/moonshotSchemas'
import { NameButton, Panel, ScrollX } from './moonshot.styles'
import { projectPhaseLabels, projectStatusLabels, readable } from './moonshotLabels'

export type CompareTableProps = {
  projects: MoonshotProject[]
  onProjectOpen: (projectId: string) => void
  onClear: () => void
}

const numberOr = (value: number | undefined): string =>
  value === undefined ? 'No data' : String(value)

const LINES: ReadonlyArray<{ label: string; value: (project: MoonshotProject) => string }> = [
  { label: 'Investment', value: (project) => numberOr(project.investmentScore) },
  { label: 'Trading', value: (project) => numberOr(project.tradingScore) },
  { label: 'Risk', value: (project) => numberOr(project.riskScore) },
  { label: 'Evidence', value: (project) => numberOr(project.evidenceConfidence) },
  {
    label: 'Data coverage',
    value: ({ dataCoverage }) =>
      dataCoverage === undefined ? 'No data' : `${Math.round(dataCoverage * 100)}%`,
  },
  { label: 'Status', value: (project) => projectStatusLabels[project.status] },
  { label: 'Phase', value: (project) => projectPhaseLabels[project.projectPhase] },
  { label: 'Blockchain', value: ({ chains }) => chains.map(readable).join(', ') || 'Not known' },
  { label: 'Narrative', value: ({ narratives }) => narratives.map(readable).join(', ') },
]

export const CompareTable: React.FunctionComponent<CompareTableProps> = ({
  projects,
  onProjectOpen,
  onClear,
}) => (
  <Panel aria-label="Comparison">
    <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
      <Typography variant="h2">Comparison</Typography>
      <Button type="button" onClick={onClear}>
        Close
      </Button>
    </Box>
    <ScrollX>
      <Table size="small">
        <TableHead>
          <TableRow>
            <TableCell />
            {projects.map((project) => (
              <TableCell key={project.id}>
                <NameButton type="button" onClick={() => onProjectOpen(project.id)}>
                  {project.name}
                </NameButton>
              </TableCell>
            ))}
          </TableRow>
        </TableHead>
        <TableBody>
          {LINES.map((line) => (
            <TableRow key={line.label}>
              <TableCell component="th" scope="row">
                {line.label}
              </TableCell>
              {projects.map((project) => (
                <TableCell key={project.id}>{line.value(project)}</TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </ScrollX>
  </Panel>
)
