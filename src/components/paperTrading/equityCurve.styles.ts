import { Box, styled, Typography } from '@mui/material'

export const ChartPlot = styled(Box)(({ theme }) => ({
  position: 'relative',
  height: 140,
  [theme.breakpoints.up('md')]: { height: 220 },
  '& svg': { display: 'block', overflow: 'visible' },
  // The box stretches with the page; lines keep their width.
  '& line, & polyline': { fill: 'none', vectorEffect: 'non-scaling-stroke' },
  '& line': { stroke: theme.palette.text.secondary, strokeDasharray: '4 4', strokeWidth: 1 },
  '& polyline': { stroke: theme.palette.primary.main, strokeWidth: 2 },
}))

export const ChartLabel = styled(Typography)(({ theme }) => ({
  fontSize: '0.8125rem',
  fontVariantNumeric: 'tabular-nums',
  color: theme.palette.text.secondary,
}))

/** Sits on the starting-capital line. */
export const StartLabel = styled(ChartLabel)(({ theme }) => ({
  position: 'absolute',
  right: 0,
  transform: 'translateY(-50%)',
  paddingLeft: theme.spacing(0.75),
  background: theme.palette.background.default,
}))
