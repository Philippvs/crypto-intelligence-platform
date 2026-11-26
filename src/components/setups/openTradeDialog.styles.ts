import { Box, Dialog, Stack, styled, Typography } from '@mui/material'

export const TradeDialog = styled(Dialog)(({ theme }) => ({
  '& .MuiDialog-paper': {
    borderRadius: theme.shape.borderRadius,
    border: `1px solid ${theme.palette.divider}`,
    backgroundImage: 'none',
    backgroundColor: theme.palette.background.paper,
    maxWidth: 480,
  },
}))

export const DialogBody = styled(Box)(({ theme }) => ({
  display: 'grid',
  gap: theme.spacing(2.5),
  padding: theme.spacing(2.5, 2.5, 1.5),
}))

export const DialogHead = styled(Box)(({ theme }) => ({
  display: 'flex',
  alignItems: 'baseline',
  justifyContent: 'space-between',
  gap: theme.spacing(1.5),
}))

export const DialogAsset = styled(Typography)({
  fontFamily: '"Fraunces", Georgia, serif',
  fontSize: '1.25rem',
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
  gap: theme.spacing(1.25),
  gridTemplateColumns: '1fr',
  [theme.breakpoints.up('sm')]: {
    gridTemplateColumns: '1fr 1fr 1fr',
    '& > :first-of-type': {
      gridColumn: '1 / -1',
    },
  },
}))

/** Compact ticket metrics — label left, value right; one fact per row. */
export const MetricList = styled(Box)(({ theme }) => ({
  display: 'grid',
  gap: 0,
  borderTop: `1px solid ${theme.palette.divider}`,
  borderBottom: `1px solid ${theme.palette.divider}`,
}))

export const MetricRow = styled(Box)(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: '7.5rem 1fr',
  gap: theme.spacing(1.5),
  alignItems: 'baseline',
  padding: `${theme.spacing(0.85)} 0`,
  borderTop: `1px solid ${theme.palette.divider}`,
  '&:first-of-type': {
    borderTop: 0,
  },
}))

export const MetricLabel = styled(Typography)(({ theme }) => ({
  fontFamily: '"IBM Plex Mono", Menlo, monospace',
  fontSize: '0.72rem',
  color: theme.palette.text.secondary,
  lineHeight: 1.35,
}))

export const MetricValue = styled(Typography, {
  shouldForwardProp: (prop) => prop !== 'tone',
})<{ tone?: 'profit' | 'risk' | 'neutral' }>(({ theme, tone }) => ({
  fontFamily: '"IBM Plex Mono", Menlo, monospace',
  fontSize: '0.85rem',
  fontWeight: 500,
  lineHeight: 1.35,
  color:
    tone === 'profit'
      ? theme.palette.success.main
      : tone === 'risk'
        ? theme.palette.error.main
        : theme.palette.text.primary,
}))

export const MetricValueStack = styled(Box)(({ theme }) => ({
  display: 'grid',
  gap: theme.spacing(0.25),
}))

export const ProfitMeta = styled(Typography)(({ theme }) => ({
  fontFamily: '"IBM Plex Mono", Menlo, monospace',
  fontSize: '0.75rem',
  color: theme.palette.text.secondary,
  lineHeight: 1.4,
  paddingTop: theme.spacing(0.5),
}))

export const PlanStack = styled(Stack)(({ theme }) => ({
  gap: theme.spacing(2),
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
  marginBottom: theme.spacing(0.5),
}))

export const SectionTitle = styled(Typography)({
  fontFamily: '"Fraunces", Georgia, serif',
  fontSize: '0.95rem',
  fontWeight: 550,
})

export const SectionMeta = styled(Typography)(({ theme }) => ({
  fontFamily: '"IBM Plex Mono", Menlo, monospace',
  fontSize: '0.7rem',
  color: theme.palette.text.secondary,
}))

export const LevelRow = styled(Box)(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: 'minmax(5rem, 1fr) minmax(4rem, 1fr) minmax(4.5rem, 1.1fr)',
  gap: theme.spacing(1),
  alignItems: 'baseline',
  padding: `${theme.spacing(0.5)} 0`,
  borderTop: `1px solid ${theme.palette.divider}`,
}))

export const LevelPx = styled(Typography, {
  shouldForwardProp: (prop) => prop !== 'tone',
})<{ tone?: 'buy' | 'stop' | 'tp' }>(({ theme, tone }) => ({
  fontFamily: '"IBM Plex Mono", Menlo, monospace',
  fontSize: '0.85rem',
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

export const FootNote = styled(Typography)(({ theme }) => ({
  fontFamily: '"IBM Plex Mono", Menlo, monospace',
  fontSize: '0.7rem',
  color: theme.palette.text.secondary,
}))

export const StrategyBanner = styled(Box)(({ theme }) => ({
  display: 'grid',
  gap: theme.spacing(0.75),
  padding: theme.spacing(1.25),
  border: `1px solid ${theme.palette.warning.main}`,
  backgroundColor: theme.palette.action.hover,
}))

export const StrategyBannerTitle = styled(Typography)(({ theme }) => ({
  fontFamily: '"IBM Plex Mono", Menlo, monospace',
  fontSize: '0.75rem',
  fontWeight: 600,
  color: theme.palette.warning.dark,
}))

export const StrategyBannerBody = styled(Typography)(({ theme }) => ({
  fontFamily: '"IBM Plex Mono", Menlo, monospace',
  fontSize: '0.72rem',
  color: theme.palette.text.secondary,
  lineHeight: 1.45,
}))

export const CompatBadge = styled(Typography, {
  shouldForwardProp: (prop) => prop !== 'state',
})<{ state: 'DOCUMENTED' | 'UNVERIFIED' | 'UNSUPPORTED' }>(({ theme, state }) => ({
  display: 'inline',
  fontFamily: '"IBM Plex Mono", Menlo, monospace',
  fontSize: '0.65rem',
  fontWeight: 600,
  letterSpacing: '0.02em',
  color:
    state === 'DOCUMENTED'
      ? theme.palette.text.secondary
      : state === 'UNSUPPORTED'
        ? theme.palette.error.main
        : theme.palette.warning.dark,
}))

export const MetricsCaption = styled(Typography)(({ theme }) => ({
  fontFamily: '"IBM Plex Mono", Menlo, monospace',
  fontSize: '0.7rem',
  color: theme.palette.text.secondary,
  marginBottom: theme.spacing(0.5),
}))
