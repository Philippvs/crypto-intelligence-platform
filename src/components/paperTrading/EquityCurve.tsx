import type * as React from 'react'
import { Box, Button, Stack, Typography } from '@mui/material'

import type { PaperSnapshot } from '../../data/paperTradingSchemas'
import { formatMoney } from '../formatMoney'
import { ChartLabel, ChartPlot, StartLabel } from './equityCurve.styles'
import { buildEquityChart } from './equityChart'

export type EquityCurveProps = {
  snapshots: PaperSnapshot[]
  initialCapital: string
  rangeDays: number | null
  onRangeChange: (rangeDays: number | null) => void
}

const RANGES = [
  { label: '7d', days: 7 },
  { label: '30d', days: 30 },
  { label: '90d', days: 90 },
  { label: 'All', days: null },
]

function formatDay(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

export const EquityCurve: React.FunctionComponent<EquityCurveProps> = ({
  snapshots,
  initialCapital,
  rangeDays,
  onRangeChange,
}) => {
  const chart = buildEquityChart(snapshots, Number(initialCapital), rangeDays)

  return (
    <Stack spacing={1.5} sx={{ maxWidth: 720 }}>
      <Box
        sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: 2 }}
      >
        <Typography variant="h2">Portfolio value</Typography>
        <Box>
          {RANGES.map((option) => (
            <Button
              key={option.label}
              type="button"
              size="small"
              aria-pressed={rangeDays === option.days}
              variant={rangeDays === option.days ? 'outlined' : 'text'}
              onClick={() => onRangeChange(option.days)}
              sx={{ minWidth: 48 }}
            >
              {option.label}
            </Button>
          ))}
        </Box>
      </Box>

      {chart === null ? (
        <Typography color="text.secondary">
          {snapshots.length < 2
            ? 'The chart starts after your next refresh.'
            : 'Not enough history in this range. Choose a longer one.'}
        </Typography>
      ) : (
        <div>
          <ChartLabel>{formatMoney(chart.high)}</ChartLabel>
          <ChartPlot>
            <svg
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              width="100%"
              height="100%"
              role="img"
              aria-label={`Portfolio value from ${formatDay(chart.from)} to ${formatDay(chart.to)}, between ${formatMoney(chart.low)} and ${formatMoney(chart.high)}`}
            >
              <line x1="0" x2="100" y1={chart.startY} y2={chart.startY} />
              <polyline points={chart.points} />
            </svg>
            {chart.startY > 12 && chart.startY < 88 ? (
              <StartLabel style={{ top: `${chart.startY}%` }}>
                Start {formatMoney(initialCapital)}
              </StartLabel>
            ) : null}
          </ChartPlot>
          <ChartLabel>{formatMoney(chart.low)}</ChartLabel>
          <Box
            sx={{
              display: 'flex',
              justifyContent: 'space-between',
              borderTop: 1,
              borderColor: 'divider',
              pt: 0.5,
            }}
          >
            <ChartLabel>{formatDay(chart.from)}</ChartLabel>
            <ChartLabel>{formatDay(chart.to)}</ChartLabel>
          </Box>
        </div>
      )}
    </Stack>
  )
}
