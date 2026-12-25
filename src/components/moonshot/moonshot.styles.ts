import { Box, styled } from '@mui/material'

const mono = '"IBM Plex Mono", Menlo, monospace'

export const Panel = styled('section')(({ theme }) => ({
  background: theme.palette.background.paper,
  border: `1px solid ${theme.palette.divider}`,
  padding: theme.spacing(2),
  minWidth: 0,
}))

export const RowList = styled('ul')(({ theme }) => ({
  listStyle: 'none',
  margin: 0,
  padding: 0,
  background: theme.palette.background.paper,
  border: `1px solid ${theme.palette.divider}`,
}))

export const Row = styled('li')(({ theme }) => ({
  padding: `${theme.spacing(1.75)} ${theme.spacing(2)}`,
  borderBottom: `1px solid ${theme.palette.divider}`,
  '&:last-child': { borderBottom: 0 },
}))

/** Name and facts on the left, scores and actions on the right; stacked on phones. */
export const RowGrid = styled(Box)(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr) auto',
  gap: `${theme.spacing(1)} ${theme.spacing(3)}`,
  alignItems: 'start',
  [theme.breakpoints.down('md')]: { gridTemplateColumns: 'minmax(0, 1fr)' },
}))

export const NameButton = styled('button')(({ theme }) => ({
  padding: 0,
  border: 0,
  background: 'none',
  textAlign: 'left',
  cursor: 'pointer',
  color: theme.palette.text.primary,
  fontFamily: '"Fraunces", Georgia, serif',
  fontSize: '1.15rem',
  fontWeight: 550,
  letterSpacing: '-0.01em',
  '&:hover': { textDecoration: 'underline', textUnderlineOffset: '0.2em' },
  '&:focus-visible': { outline: `2px solid ${theme.palette.primary.main}`, outlineOffset: 2 },
}))

export type Tone = 'neutral' | 'info' | 'good' | 'warn' | 'bad'

export const Tag = styled('span', { shouldForwardProp: (prop) => prop !== 'tone' })<{
  tone?: Tone
}>(({ theme, tone = 'neutral' }) => {
  const color = {
    neutral: theme.palette.text.secondary,
    info: theme.palette.primary.main,
    good: theme.palette.success.main,
    warn: theme.palette.warning.main,
    bad: theme.palette.error.main,
  }[tone]
  return {
    display: 'inline-block',
    fontFamily: mono,
    fontSize: '0.75rem',
    lineHeight: 1.5,
    color,
    border: `1px solid ${color}`,
    padding: `0 ${theme.spacing(0.75)}`,
    whiteSpace: 'nowrap',
  }
})

export const ScoreGrid = styled('dl')(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: 'repeat(4, minmax(4.75rem, 1fr))',
  gap: theme.spacing(1),
  margin: 0,
  '& dt': { fontFamily: mono, fontSize: '0.72rem', color: theme.palette.text.secondary },
  '& dd': { margin: 0, fontFamily: mono, fontSize: '1.05rem', fontWeight: 600 },
  '& dd small': { fontSize: '0.75rem', fontWeight: 400, color: theme.palette.text.secondary },
}))

/** Label and value pairs that wrap into as many columns as fit. */
export const FactGrid = styled('dl')(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fill, minmax(11rem, 1fr))',
  gap: theme.spacing(1.5),
  margin: 0,
  '& dt': { fontFamily: mono, fontSize: '0.72rem', color: theme.palette.text.secondary },
  '& dd': { margin: 0, fontSize: '0.925rem', overflowWrap: 'anywhere' },
}))

export const PlainList = styled('ul')(({ theme }) => ({
  margin: 0,
  paddingLeft: theme.spacing(2.5),
  '& li + li': { marginTop: theme.spacing(0.5) },
}))

export const StatementItem = styled('li')(({ theme }) => ({
  listStyle: 'none',
  padding: `${theme.spacing(1)} 0`,
  borderTop: `1px solid ${theme.palette.divider}`,
  overflowWrap: 'anywhere',
}))

export const TwoColumns = styled(Box)(({ theme }) => ({
  display: 'grid',
  gap: theme.spacing(2),
  gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
  [theme.breakpoints.down('md')]: { gridTemplateColumns: 'minmax(0, 1fr)' },
}))

export const ScrollX = styled(Box)({ overflowX: 'auto' })
