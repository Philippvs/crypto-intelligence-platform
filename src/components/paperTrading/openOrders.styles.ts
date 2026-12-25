import { Box, styled, Table, TableCell, TableHead, TableRow, Typography } from '@mui/material'

export type OrderTone = 'buy' | 'takeProfit' | 'stop'

export const SetupGroup = styled(Box)(({ theme }) => ({
  background: theme.palette.background.paper,
  border: `1px solid ${theme.palette.divider}`,
}))

export const SetupGroupHead = styled(Box)(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'baseline',
  columnGap: theme.spacing(1.5),
  padding: `${theme.spacing(1.25)} ${theme.spacing(2)}`,
  borderBottom: `1px solid ${theme.palette.divider}`,
  background: 'rgba(18, 21, 26, 0.02)',
}))

export const TradeBlock = styled(Box)(({ theme }) => ({
  '& + &': { borderTop: `1px solid ${theme.palette.divider}` },
}))

export const TradeLine = styled(Typography)(({ theme }) => ({
  padding: `${theme.spacing(1)} ${theme.spacing(2)} 0`,
  fontSize: '0.875rem',
  color: theme.palette.text.secondary,
}))

/** Fixed tracks keep prices aligned across all groups. */
export const LadderTable = styled(Table)({
  tableLayout: 'fixed',
})

/** Column names for screen readers; the values explain themselves visually. */
export const HiddenTableHead = styled(TableHead)({
  position: 'absolute',
  width: 1,
  height: 1,
  overflow: 'hidden',
  clipPath: 'inset(50%)',
  whiteSpace: 'nowrap',
})

export const LadderRow = styled(TableRow)({
  '&:last-child > td': { borderBottom: 0 },
})

export const LadderCell = styled(TableCell)(({ theme }) => ({
  padding: `${theme.spacing(0.75)} ${theme.spacing(1)}`,
  verticalAlign: 'baseline',
  overflowWrap: 'anywhere',
  '&:first-of-type': { paddingLeft: theme.spacing(2) },
  '&:last-of-type': { paddingRight: theme.spacing(2) },
}))

/** Same colors as the levels in the Open trade dialog. */
export const LadderPrice = styled('span', {
  shouldForwardProp: (prop) => prop !== 'tone',
})<{ tone: OrderTone }>(({ theme, tone }) => ({
  fontFamily: '"IBM Plex Mono", Menlo, monospace',
  fontWeight: 600,
  color:
    tone === 'buy'
      ? theme.palette.success.main
      : tone === 'stop'
        ? theme.palette.error.main
        : theme.palette.primary.main,
}))
