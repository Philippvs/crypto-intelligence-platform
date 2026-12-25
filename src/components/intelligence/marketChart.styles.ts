import { Box, styled } from '@mui/material'

import { Meta } from './workspace.styles'

/** Fixed height, so the chart does not move when the reset button appears. */
export const ChartHeader = styled(Box)(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: theme.spacing(2),
  minHeight: 32,
}))

/** Only a mouse can select, so touch devices get no hint. */
export const ZoomHint = styled(Meta)({
  '@media (hover: none)': { display: 'none' },
})

export const SelectionSurface = styled('g')(({ theme }) => ({
  cursor: 'crosshair',
  userSelect: 'none',
  '& .dimmed': { fill: theme.palette.background.paper, opacity: 0.68 },
  '& .edge': { stroke: theme.palette.primary.main, strokeWidth: 1 },
  '& .label': { fill: theme.palette.text.primary },
  '& text': {
    fill: theme.palette.background.paper,
    fontFamily: '"IBM Plex Mono", Menlo, monospace',
    fontSize: 11,
  },
}))
