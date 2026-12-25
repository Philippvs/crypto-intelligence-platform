import { Box, Stack, styled, Typography } from '@mui/material'

export const Desk = styled(Stack)(({ theme }) => ({
  gap: theme.spacing(3),
  '@media (prefers-reduced-motion: no-preference)': {
    animation: 'cetusReveal 480ms ease-out',
  },
  '@keyframes cetusReveal': {
    from: { opacity: 0, transform: 'translateY(6px)' },
    to: { opacity: 1, transform: 'translateY(0)' },
  },
}))

export const DeskTitle = styled(Typography)({
  fontFamily: '"Fraunces", Georgia, serif',
  fontSize: '1.75rem',
  fontWeight: 550,
  letterSpacing: '-0.02em',
  lineHeight: 1.2,
})

export const DeskLead = styled(Typography)(({ theme }) => ({
  marginTop: theme.spacing(0.5),
  maxWidth: '36rem',
  color: theme.palette.text.secondary,
}))

export const DeskTable = styled(Box)(({ theme }) => ({
  background: theme.palette.background.paper,
  border: `1px solid ${theme.palette.divider}`,
}))

export const AssetBlock = styled(Box)(({ theme }) => ({
  borderTop: `1px solid ${theme.palette.divider}`,
}))

export const AssetHeader = styled(Box)(({ theme }) => ({
  display: 'flex',
  alignItems: 'baseline',
  justifyContent: 'space-between',
  gap: theme.spacing(2),
  padding: `${theme.spacing(1.25)} ${theme.spacing(2)}`,
  borderBottom: `1px solid ${theme.palette.divider}`,
  background: 'rgba(18, 21, 26, 0.02)',
}))

export const AssetName = styled(Typography)({
  fontFamily: '"Fraunces", Georgia, serif',
  fontSize: '1.15rem',
  fontWeight: 550,
  letterSpacing: '-0.01em',
})

export const SpotReadout = styled(Typography)(({ theme }) => ({
  fontFamily: '"IBM Plex Mono", Menlo, monospace',
  fontSize: '0.85rem',
  color: theme.palette.text.secondary,
}))

/** Shared tracks so the label row and data rows stay aligned. */
export const deskGridColumns =
  '4.5rem minmax(0, 1.15fr) minmax(4.25rem, 0.7fr) minmax(0, 1.25fr) minmax(4.5rem, 0.8fr) minmax(0, 1.1fr) 10.5rem'

export const DeskColHeader = styled(Box)(({ theme }) => ({
  display: 'none',
  [theme.breakpoints.up('md')]: {
    display: 'grid',
    gridTemplateColumns: deskGridColumns,
    columnGap: theme.spacing(1.5),
    alignItems: 'end',
    padding: `${theme.spacing(1)} ${theme.spacing(2)} ${theme.spacing(0.75)}`,
    borderBottom: `1px solid ${theme.palette.divider}`,
    background: 'rgba(18, 21, 26, 0.02)',
  },
}))

export const SetupRow = styled(Box)(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: deskGridColumns,
  columnGap: theme.spacing(1.5),
  alignItems: 'start',
  padding: `${theme.spacing(1.5)} ${theme.spacing(2)}`,
  borderBottom: `1px solid ${theme.palette.divider}`,
  '&:last-child': {
    borderBottom: 0,
  },
  [theme.breakpoints.down('md')]: {
    gridTemplateColumns: 'minmax(0, 1fr) auto',
    columnGap: theme.spacing(1),
    rowGap: theme.spacing(0.75),
  },
}))

export const RowActions = styled(Box)(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  gap: theme.spacing(0.75),
  justifyContent: 'flex-end',
}))

export const OpenTradeButton = styled('button')(({ theme }) => ({
  fontFamily: '"IBM Plex Mono", Menlo, monospace',
  fontSize: '0.75rem',
  border: `1px solid ${theme.palette.divider}`,
  background: theme.palette.background.paper,
  color: theme.palette.text.primary,
  cursor: 'pointer',
  padding: `${theme.spacing(0.5)} ${theme.spacing(1)}`,
  lineHeight: 1.2,
  whiteSpace: 'nowrap',
  '&:hover': {
    borderColor: theme.palette.text.secondary,
  },
  '&:focus-visible': {
    outline: `2px solid ${theme.palette.primary.main}`,
    outlineOffset: 2,
  },
  '&:disabled': {
    opacity: 0.45,
    cursor: 'not-allowed',
  },
}))
export const ColLabel = styled(Typography)(({ theme }) => ({
  fontFamily: '"IBM Plex Mono", Menlo, monospace',
  fontSize: '0.7rem',
  color: theme.palette.text.secondary,
  marginBottom: theme.spacing(0.25),
}))

export const Mono = styled(Typography)({
  fontFamily: '"IBM Plex Mono", Menlo, monospace',
  fontSize: '0.85rem',
  lineHeight: 1.35,
})

export const SideMark = styled(Typography, {
  shouldForwardProp: (prop) => prop !== 'direction',
})<{ direction: 'long' | 'short' }>(({ theme, direction }) => ({
  fontFamily: '"IBM Plex Mono", Menlo, monospace',
  fontSize: '0.8rem',
  fontWeight: 600,
  color: direction === 'long' ? theme.palette.success.main : theme.palette.error.main,
}))

export const DistanceMark = styled(Typography, {
  shouldForwardProp: (prop) => prop !== 'emphasis',
})<{ emphasis?: boolean }>(({ theme, emphasis }) => ({
  fontFamily: '"IBM Plex Mono", Menlo, monospace',
  fontSize: '0.85rem',
  fontWeight: emphasis ? 600 : 400,
  color: emphasis ? theme.palette.text.primary : theme.palette.text.secondary,
}))

export const MetaButton = styled('button')(({ theme }) => ({
  fontFamily: '"IBM Plex Mono", Menlo, monospace',
  fontSize: '0.75rem',
  width: 28,
  height: 28,
  border: `1px solid ${theme.palette.divider}`,
  background: theme.palette.background.paper,
  color: theme.palette.text.secondary,
  cursor: 'pointer',
  padding: 0,
  lineHeight: 1,
  '&:hover': {
    borderColor: theme.palette.text.secondary,
    color: theme.palette.text.primary,
  },
  '&:focus-visible': {
    outline: `2px solid ${theme.palette.primary.main}`,
    outlineOffset: 2,
  },
  '&[aria-expanded="true"]': {
    borderColor: theme.palette.primary.main,
    color: theme.palette.primary.main,
  },
}))

export const MetaPanel = styled(Box)(({ theme }) => ({
  padding: theme.spacing(1.5),
  maxWidth: 320,
  display: 'grid',
  gap: theme.spacing(1),
}))

export const MetaRow = styled(Box)({
  display: 'grid',
  gridTemplateColumns: '5.5rem 1fr',
  gap: 8,
  alignItems: 'start',
})

export const MetaKey = styled(Typography)(({ theme }) => ({
  fontFamily: '"IBM Plex Mono", Menlo, monospace',
  fontSize: '0.7rem',
  color: theme.palette.text.secondary,
}))

export const MetaVal = styled(Typography)({
  fontFamily: '"IBM Plex Mono", Menlo, monospace',
  fontSize: '0.75rem',
  lineHeight: 1.4,
  wordBreak: 'break-word',
})

export const FilterButton = styled('button')(({ theme }) => ({
  padding: `${theme.spacing(0.25)} 0`,
  border: 0,
  background: 'none',
  font: 'inherit',
  fontSize: '0.875rem',
  color: theme.palette.text.secondary,
  textDecoration: 'underline',
  textUnderlineOffset: '0.2em',
  cursor: 'pointer',
  '&:hover': {
    color: theme.palette.text.primary,
  },
  '&:focus-visible': {
    outline: `2px solid ${theme.palette.primary.main}`,
    outlineOffset: 2,
  },
}))

export const LadderList = styled('dl')(({ theme }) => ({
  margin: `${theme.spacing(0.5)} 0 0`,
  maxWidth: 420,
}))

/** One price level; colors match the orders on the Paper desk. */
export const LadderLevelRow = styled('div', {
  shouldForwardProp: (prop) => prop !== 'kind',
})<{ kind: 'target' | 'entry' | 'now' | 'stop' }>(({ theme, kind }) => ({
  display: 'flex',
  justifyContent: 'space-between',
  gap: theme.spacing(2),
  padding: `${theme.spacing(0.5)} 0`,
  fontSize: '0.925rem',
  // The current price is the marker on the ladder, not one of its levels.
  ...(kind === 'now'
    ? { borderTop: `1px dashed ${theme.palette.text.secondary}`, marginTop: theme.spacing(0.5) }
    : {}),
  '& dd': {
    margin: 0,
    fontFamily: '"IBM Plex Mono", Menlo, monospace',
    fontWeight: kind === 'now' ? 400 : 600,
    color: {
      target: theme.palette.primary.main,
      entry: theme.palette.success.main,
      now: theme.palette.text.primary,
      stop: theme.palette.error.main,
    }[kind],
  },
}))
