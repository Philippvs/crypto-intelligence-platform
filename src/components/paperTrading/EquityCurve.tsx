import type * as React from 'react'
import { Box, Typography } from '@mui/material'

import type { PaperSnapshot } from '../../data/paperTradingSchemas'

export type EquityCurveProps = {
  snapshots: PaperSnapshot[]
  initialCapital: string
  rangeDays: number | null
}

function filterSnapshots(snapshots: PaperSnapshot[], rangeDays: number | null): PaperSnapshot[] {
  if (rangeDays === null || snapshots.length === 0) return snapshots
  const latest = Date.parse(snapshots[snapshots.length - 1].timestamp)
  const cutoff = latest - rangeDays * 24 * 60 * 60 * 1000
  return snapshots.filter((snap) => Date.parse(snap.timestamp) >= cutoff)
}

export const EquityCurve: React.FunctionComponent<EquityCurveProps> = ({
  snapshots,
  initialCapital,
  rangeDays,
}) => {
  const rows = filterSnapshots(snapshots, rangeDays)
  const width = 720
  const height = 220
  const pad = 24

  if (rows.length === 0) {
    return (
      <Box sx={{ borderBottom: 1, borderColor: 'divider', py: 4 }}>
        <Typography color="text.secondary">No equity history yet.</Typography>
      </Box>
    )
  }

  const values = rows.map((row) => Number(row.portfolioValue))
  const initial = Number(initialCapital)
  const min = Math.min(...values, initial)
  const max = Math.max(...values, initial)
  const span = max - min || 1

  const points = rows
    .map((row, index) => {
      const x = pad + (index / Math.max(rows.length - 1, 1)) * (width - pad * 2)
      const y = height - pad - ((Number(row.portfolioValue) - min) / span) * (height - pad * 2)
      return `${x},${y}`
    })
    .join(' ')

  const initialY = height - pad - ((initial - min) / span) * (height - pad * 2)

  return (
    <Box sx={{ borderBottom: 1, borderColor: 'divider', pb: 2 }}>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        width="100%"
        height={220}
        role="img"
        aria-label="Portfolio equity curve"
      >
        <line
          x1={pad}
          x2={width - pad}
          y1={initialY}
          y2={initialY}
          stroke="#c8ced6"
          strokeDasharray="4 4"
        />
        <polyline fill="none" stroke="#2a5f8f" strokeWidth="2" points={points} />
      </svg>
      <Typography
        variant="caption"
        sx={{ fontFamily: '"IBM Plex Mono", monospace', color: 'text.secondary' }}
      >
        Dashed line = initial capital ({initialCapital})
      </Typography>
    </Box>
  )
}
