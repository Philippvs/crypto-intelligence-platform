import type * as React from 'react'
import {
  Box,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material'

import type { MoonshotScore } from '../../data/moonshotSchemas'
import { ScrollX } from './moonshot.styles'
import { formatDateTime, readable } from './moonshotLabels'

const FAMILIES = [
  { id: 'investment', label: 'Investment, higher is better' },
  { id: 'trading', label: 'Trading, higher is better' },
  { id: 'risk', label: 'Risk, higher is riskier' },
] as const

const shown = (value: number | undefined): string | number => value ?? 'No data'

export const ScoreBreakdown: React.FunctionComponent<{ score: MoonshotScore }> = ({ score }) => (
  <details>
    <summary>How the scores were calculated</summary>
    <Stack spacing={2} sx={{ mt: 1.5 }}>
      <Typography variant="body2" color="text.secondary">
        The app calculates totals from Grok’s ratings with weights {score.scoreVersion}. Without
        data for at least half of the weight there is no total. Source diversity:{' '}
        {score.discoveryDiversity} of 100.
      </Typography>
      {FAMILIES.map(({ id, label }) => (
        <Box key={id}>
          <Typography variant="h3">
            {label} ({Math.round(score.coverage[id] * 100)}% of the data)
          </Typography>
          <ScrollX>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Part</TableCell>
                  <TableCell align="right">Rating</TableCell>
                  <TableCell align="right">Weight</TableCell>
                  <TableCell>Reason</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {Object.entries(score.dimensions[id])
                  .sort(([, a], [, b]) => b.weight - a.weight)
                  .map(([name, dimension]) => (
                    <TableRow key={name}>
                      <TableCell>{readable(name)}</TableCell>
                      <TableCell align="right">{dimension.score ?? 'No data'}</TableCell>
                      <TableCell align="right">{Math.round(dimension.weight * 100)}%</TableCell>
                      <TableCell>
                        {dimension.reasoning}
                        {dimension.cappedFrom !== undefined
                          ? ` Lowered from ${dimension.cappedFrom}: only social media supports it.`
                          : ''}
                      </TableCell>
                    </TableRow>
                  ))}
              </TableBody>
            </Table>
          </ScrollX>
        </Box>
      ))}
    </Stack>
  </details>
)

export const ScoreHistory: React.FunctionComponent<{ scores: MoonshotScore[] }> = ({ scores }) => (
  <ScrollX>
    <Table size="small" aria-label="Score history">
      <TableHead>
        <TableRow>
          <TableCell>Date</TableCell>
          <TableCell align="right">Investment</TableCell>
          <TableCell align="right">Trading</TableCell>
          <TableCell align="right">Risk</TableCell>
          <TableCell align="right">Evidence</TableCell>
          <TableCell align="right">Data</TableCell>
        </TableRow>
      </TableHead>
      <TableBody>
        {scores.map((score) => (
          <TableRow key={score.id}>
            <TableCell>{formatDateTime(score.createdAt)}</TableCell>
            <TableCell align="right">{shown(score.investmentScore)}</TableCell>
            <TableCell align="right">{shown(score.tradingScore)}</TableCell>
            <TableCell align="right">{shown(score.riskScore)}</TableCell>
            <TableCell align="right">{shown(score.evidenceConfidence)}</TableCell>
            <TableCell align="right">{Math.round(score.dataCoverage * 100)}%</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  </ScrollX>
)
