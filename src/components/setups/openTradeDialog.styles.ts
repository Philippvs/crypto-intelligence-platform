import { Box, Dialog, Stack, styled, Typography } from '@mui/material'

export const TradeDialog = styled(Dialog)(({ theme }) => ({
  '& .MuiDialog-paper': {
    borderRadius: theme.shape.borderRadius,
    border: `1px solid ${theme.palette.divider}`,
    backgroundImage: 'none',
    backgroundColor: theme.palette.background.paper,
    maxWidth: 520,
  },
}))

export const DialogHead = styled(Box)(({ theme }) => ({
  display: 'flex',
  alignItems: 'baseline',
  justifyContent: 'space-between',
  gap: theme.spacing(2),
  padding: `${theme.spacing(2.5)} ${theme.spacing(3)} ${theme.spacing(1)}`,
}))

export const DialogAsset = styled(Typography)({
  fontFamily: '"Fraunces", Georgia, serif',
  fontSize: '1.35rem',
  fontWeight: 550,
  letterSpacing: '-0.02em',
  lineHeight: 1.2,
})

export const PreviewBadge = styled(Typography)(({ theme }) => ({
  fontFamily: '"IBM Plex Mono", Menlo, monospace',
  fontSize: '0.7rem',
  color: theme.palette.text.secondary,
  border: `1px solid ${theme.palette.divider}`,
  padding: `${theme.spacing(0.25)} ${theme.spacing(0.75)}`,
}))

export const Controls = styled(Box)(({ theme }) => ({
  display: 'grid',
  gap: theme.spacing(1.5),
  gridTemplateColumns: '1fr',
  padding: `0 ${theme.spacing(3)}`,
  [theme.breakpoints.up('sm')]: {
    gridTemplateColumns: '1.4fr 1fr 0.7fr',
    alignItems: 'start',
  },
}))

/** One memorable readout — not another boxed table. */
export const ProfitHero = styled(Box)(({ theme }) => ({
  margin: `${theme.spacing(2.5)} ${theme.spacing(3)} 0`,
  paddingBottom: theme.spacing(2),
  borderBottom: `1px solid ${theme.palette.divider}`,
}))

export const ProfitLabel = styled(Typography)(({ theme }) => ({
  fontFamily: '"IBM Plex Mono", Menlo, monospace',
  fontSize: '0.75rem',
  color: theme.palette.text.secondary,
  marginBottom: theme.spacing(0.5),
}))

export const ProfitBig = styled(Typography)(({ theme }) => ({
  fontFamily: '"Fraunces", Georgia, serif',
  fontSize: '1.85rem',
  fontWeight: 550,
  letterSpacing: '-0.03em',
  lineHeight: 1.1,
  color: theme.palette.success.main,
}))

export const ProfitSub = styled(Typography)(({ theme }) => ({
  fontFamily: '"IBM Plex Mono", Menlo, monospace',
  fontSize: '0.8rem',
  color: theme.palette.text.secondary,
  marginTop: theme.spacing(0.75),
  lineHeight: 1.45,
}))

export const PlanStack = styled(Stack)(({ theme }) => ({
  gap: theme.spacing(2.5),
  padding: `${theme.spacing(2)} ${theme.spacing(3)} ${theme.spacing(1)}`,
}))

export const PlanSection = styled(Box)({
  display: 'grid',
  gap: 0,
})

export const SectionHead = styled(Box)(({ theme }) => ({
  display: 'flex',
  alignItems: 'baseline',
  justifyContent: 'space-between',
  gap: theme.spacing(1),
  marginBottom: theme.spacing(0.75),
}))

export const SectionTitle = styled(Typography)({
  fontFamily: '"Fraunces", Georgia, serif',
  fontSize: '1rem',
  fontWeight: 550,
})

export const SectionMeta = styled(Typography)(({ theme }) => ({
  fontFamily: '"IBM Plex Mono", Menlo, monospace',
  fontSize: '0.7rem',
  color: theme.palette.text.secondary,
}))

export const LevelRow = styled(Box)(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: 'minmax(5.5rem, 0.9fr) minmax(4rem, 1fr) minmax(5rem, 1.1fr)',
  gap: theme.spacing(1),
  alignItems: 'baseline',
  padding: `${theme.spacing(0.65)} 0`,
  borderTop: `1px solid ${theme.palette.divider}`,
}))

export const TpEditRow = styled(Box)(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: '1fr auto auto',
  gap: theme.spacing(1),
  alignItems: 'center',
  padding: `${theme.spacing(0.5)} 0`,
  borderTop: `1px solid ${theme.palette.divider}`,
}))

export const LevelPx = styled(Typography, {
  shouldForwardProp: (prop) => prop !== 'tone',
})<{ tone?: 'buy' | 'stop' | 'tp' }>(({ theme, tone }) => ({
  fontFamily: '"IBM Plex Mono", Menlo, monospace',
  fontSize: '0.9rem',
  fontWeight: 600,
  color:
    tone === 'buy'
      ? theme.palette.success.main
      : tone === 'stop'
        ? theme.palette.error.main
        : tone === 'tp'
          ? theme.palette.primary.main
          : theme.palette.text.primary,
}))

export const LevelSz = styled(Typography)(({ theme }) => ({
  fontFamily: '"IBM Plex Mono", Menlo, monospace',
  fontSize: '0.8rem',
  color: theme.palette.text.primary,
}))

export const LevelHint = styled(Typography)(({ theme }) => ({
  fontFamily: '"IBM Plex Mono", Menlo, monospace',
  fontSize: '0.75rem',
  color: theme.palette.text.secondary,
  textAlign: 'right',
}))

export const GhostAction = styled('button')(({ theme }) => ({
  fontFamily: '"IBM Plex Mono", Menlo, monospace',
  fontSize: '0.75rem',
  border: 0,
  background: 'transparent',
  color: theme.palette.text.secondary,
  cursor: 'pointer',
  padding: `${theme.spacing(0.25)} ${theme.spacing(0.5)}`,
  '&:hover': {
    color: theme.palette.text.primary,
  },
  '&:focus-visible': {
    outline: `2px solid ${theme.palette.primary.main}`,
    outlineOffset: 2,
  },
}))

export const FootNote = styled(Typography)(({ theme }) => ({
  fontFamily: '"IBM Plex Mono", Menlo, monospace',
  fontSize: '0.75rem',
  color: theme.palette.text.secondary,
}))
