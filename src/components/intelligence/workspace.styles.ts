import { Box, Stack, styled, Typography } from '@mui/material'

export const Workspace = styled(Stack)(({ theme }) => ({
  gap: theme.spacing(3),
  '@media (prefers-reduced-motion: no-preference)': {
    animation: 'cetusReveal 480ms ease-out',
  },
  '@keyframes cetusReveal': {
    from: { opacity: 0, transform: 'translateY(6px)' },
    to: { opacity: 1, transform: 'translateY(0)' },
  },
}))

export const Surface = styled(Box)(({ theme }) => ({
  background: theme.palette.background.paper,
  border: `1px solid ${theme.palette.divider}`,
  padding: theme.spacing(2),
}))

export const SectionTitle = styled(Typography)(({ theme }) => ({
  fontFamily: '"Fraunces", Georgia, serif',
  fontSize: '1.2rem',
  fontWeight: 550,
  letterSpacing: '-0.01em',
  marginBottom: theme.spacing(1.5),
}))

export const Meta = styled(Typography)(({ theme }) => ({
  fontFamily: '"IBM Plex Mono", Menlo, monospace',
  fontSize: '0.75rem',
  color: theme.palette.text.secondary,
}))

export const OverviewGrid = styled(Box)(({ theme }) => ({
  display: 'grid',
  gap: theme.spacing(2),
  [theme.breakpoints.up('md')]: {
    gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
  },
}))

export const OverviewPanel = styled(Surface)(({ theme }) => ({
  display: 'grid',
  gap: theme.spacing(1.25),
  minHeight: 140,
  alignContent: 'start',
}))

export const PanelLabel = styled(Typography)(({ theme }) => ({
  fontFamily: '"IBM Plex Mono", Menlo, monospace',
  fontSize: '0.75rem',
  color: theme.palette.text.secondary,
}))

export const AssetSwitcher = styled(Box)(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  gap: theme.spacing(0.75),
}))

export const AssetTab = styled('button', {
  shouldForwardProp: (prop) => prop !== 'active',
})<{ active?: boolean }>(({ theme, active }) => ({
  fontFamily: '"IBM Plex Mono", Menlo, monospace',
  fontSize: '0.8rem',
  border: `1px solid ${active ? theme.palette.text.primary : theme.palette.divider}`,
  background: active ? 'rgba(18, 21, 26, 0.05)' : theme.palette.background.paper,
  color: active ? theme.palette.text.primary : theme.palette.text.secondary,
  padding: `${theme.spacing(0.5)} ${theme.spacing(1)}`,
  cursor: 'pointer',
  '&:focus-visible': {
    outline: `2px solid ${theme.palette.primary.main}`,
    outlineOffset: 2,
  },
}))

export const SegmentRow = styled(Box)(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  gap: theme.spacing(0.75),
}))

export const SegmentButton = styled('button', {
  shouldForwardProp: (prop) => prop !== 'active',
})<{ active?: boolean }>(({ theme, active }) => ({
  fontFamily: '"IBM Plex Mono", Menlo, monospace',
  fontSize: '0.75rem',
  border: `1px solid ${active ? theme.palette.primary.main : theme.palette.divider}`,
  background: active ? 'rgba(42, 95, 143, 0.08)' : 'transparent',
  color: active ? theme.palette.primary.dark : theme.palette.text.secondary,
  padding: `${theme.spacing(0.4)} ${theme.spacing(0.9)}`,
  cursor: 'pointer',
}))

export const StatusChip = styled('span', {
  shouldForwardProp: (prop) => prop !== 'tone',
})<{ tone: 'bull' | 'bear' | 'warn' | 'ai' | 'neutral' }>(({ theme, tone }) => {
  const colors = {
    bull: theme.palette.success.main,
    bear: theme.palette.error.main,
    warn: theme.palette.warning.main,
    ai: theme.palette.info.main,
    neutral: theme.palette.text.secondary,
  }
  return {
    display: 'inline-block',
    fontFamily: '"IBM Plex Mono", Menlo, monospace',
    fontSize: '0.7rem',
    color: colors[tone],
    border: `1px solid ${colors[tone]}`,
    padding: '2px 6px',
  }
})

export const TwoCol = styled(Box)(({ theme }) => ({
  display: 'grid',
  gap: theme.spacing(2),
  [theme.breakpoints.up('lg')]: {
    gridTemplateColumns: 'minmax(0, 1.4fr) minmax(0, 1fr)',
  },
}))

export const Mono = styled('span')({
  fontFamily: '"IBM Plex Mono", Menlo, monospace',
  fontVariantNumeric: 'tabular-nums',
})

export const EmptyNote = styled(Typography)(({ theme }) => ({
  color: theme.palette.text.secondary,
  fontSize: '0.95rem',
}))

export const Timeline = styled('ul')(({ theme }) => ({
  listStyle: 'none',
  margin: 0,
  padding: 0,
  display: 'grid',
  gap: theme.spacing(1.5),
}))
