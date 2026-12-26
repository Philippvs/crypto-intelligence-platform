import { Box, styled } from '@mui/material'

const mono = '"IBM Plex Mono", Menlo, monospace'

export const Panel = styled('section')(({ theme }) => ({
  background: theme.palette.background.paper,
  border: `1px solid ${theme.palette.divider}`,
  padding: theme.spacing(2),
  minWidth: 0,
  overflowWrap: 'anywhere',
}))

const COLUMNS = 'minmax(0, 2fr) 4.5rem 6rem 6rem minmax(0, 1.6fr) 5.5rem'

export const CoinColumns = styled('div')(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: COLUMNS,
  gap: theme.spacing(2),
  padding: `0 ${theme.spacing(2)} ${theme.spacing(0.75)}`,
  fontSize: '0.8rem',
  color: theme.palette.text.secondary,
  '& > :nth-of-type(2), & > :nth-of-type(3), & > :nth-of-type(4)': { textAlign: 'right' },
  [theme.breakpoints.down('md')]: { display: 'none' },
}))

export const CoinRows = styled('ul')(({ theme }) => ({
  listStyle: 'none',
  margin: 0,
  padding: 0,
  background: theme.palette.background.paper,
  border: `1px solid ${theme.palette.divider}`,
}))

/** One line on a wide screen; on a phone name and actions first, then figures, then the risk. */
export const CoinRow = styled('li')(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: COLUMNS,
  gridTemplateAreas: '"name score cap liquidity risk actions"',
  gap: theme.spacing(2),
  alignItems: 'center',
  padding: `${theme.spacing(1.5)} ${theme.spacing(2)}`,
  borderBottom: `1px solid ${theme.palette.divider}`,
  '&:last-child': { borderBottom: 0 },
  [theme.breakpoints.down('md')]: {
    gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
    gridTemplateAreas: '"name name actions" "score cap liquidity" "risk risk risk"',
    gap: `${theme.spacing(1.25)} ${theme.spacing(1)}`,
  },
}))

/** The label is visible on phones and read out everywhere. */
export const RowFigure = styled('div')(({ theme }) => ({
  fontFamily: mono,
  fontSize: '0.95rem',
  textAlign: 'right',
  '& > small': {
    display: 'block',
    fontFamily: theme.typography.fontFamily,
    fontSize: '0.75rem',
    color: theme.palette.text.secondary,
  },
  '& > .label': {
    position: 'absolute',
    width: 1,
    height: 1,
    overflow: 'hidden',
    clipPath: 'inset(50%)',
  },
  [theme.breakpoints.down('md')]: {
    textAlign: 'left',
    '& > .label': { position: 'static', width: 'auto', height: 'auto', clipPath: 'none' },
  },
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
  overflowWrap: 'anywhere',
  '&:hover': { textDecoration: 'underline', textUnderlineOffset: '0.2em' },
  '&:focus-visible': { outline: `2px solid ${theme.palette.primary.main}`, outlineOffset: 2 },
}))

/** Label and value pairs that wrap into as many columns as fit. */
export const FactGrid = styled('dl')(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fill, minmax(8.5rem, 1fr))',
  gap: theme.spacing(1.5),
  margin: 0,
  '& dt': { fontSize: '0.8rem', color: theme.palette.text.secondary },
  '& dd': { margin: 0, fontFamily: mono, fontSize: '0.95rem' },
}))

export const PlainList = styled('ul')(({ theme }) => ({
  margin: 0,
  paddingLeft: theme.spacing(2.5),
  overflowWrap: 'anywhere',
  '& li + li': { marginTop: theme.spacing(0.5) },
}))

/** Research on the left, note and figures on the right. On phones one column, sorted by `order`. */
export const CoinLayout = styled(Box)(({ theme }) => ({
  display: 'grid',
  gap: theme.spacing(2),
  alignItems: 'start',
  gridTemplateColumns: 'minmax(0, 3fr) minmax(0, 2fr)',
  '& > *': { display: 'grid', gap: theme.spacing(2), minWidth: 0 },
  [theme.breakpoints.down('md')]: {
    gridTemplateColumns: 'minmax(0, 1fr)',
    '& > *': { display: 'contents' },
  },
}))

export const ScoreRow = styled('li')(({ theme }) => ({
  listStyle: 'none',
  display: 'grid',
  gridTemplateColumns: '7rem minmax(0, 1fr) 4.5rem',
  gap: `${theme.spacing(0.25)} ${theme.spacing(1.5)}`,
  alignItems: 'center',
  padding: `${theme.spacing(1)} 0`,
  '& > .points': { fontFamily: mono, fontSize: '0.9rem', textAlign: 'right' },
}))

/** Criterion, its value and its points. */
export const CriterionList = styled('ul')(({ theme }) => ({
  gridColumn: '1 / -1',
  listStyle: 'none',
  margin: 0,
  padding: 0,
  fontSize: '0.875rem',
  color: theme.palette.text.secondary,
  '& > li': {
    display: 'grid',
    gridTemplateColumns: 'minmax(0, 1fr) auto 4.5rem',
    gap: `0 ${theme.spacing(1.5)}`,
    padding: `${theme.spacing(0.25)} 0`,
  },
  '& .value': { fontFamily: mono, fontSize: '0.85rem', textAlign: 'right' },
  '& small': { gridColumn: '1 / -1' },
}))

export const CheckColumns = styled('div')(({ theme }) => ({
  display: 'grid',
  gap: theme.spacing(3),
  alignItems: 'start',
  gridTemplateColumns: 'minmax(0, 3fr) minmax(0, 2fr)',
  '& > *': { minWidth: 0 },
  [theme.breakpoints.down('md')]: { gridTemplateColumns: 'minmax(0, 1fr)' },
}))

/** Name and value, below them the limits. The words carry the meaning, the color only helps. */
export const CheckList = styled('ul')(({ theme }) => ({
  listStyle: 'none',
  margin: 0,
  padding: 0,
  fontSize: '0.925rem',
  '& > li': {
    display: 'grid',
    gridTemplateColumns: 'minmax(0, 1fr) auto',
    gap: `0 ${theme.spacing(1.5)}`,
    margin: `${theme.spacing(0.75)} 0`,
    paddingLeft: theme.spacing(1.25),
    borderLeft: `4px solid ${theme.palette.divider}`,
  },
  '& .value': { fontFamily: mono, textAlign: 'right' },
  '& small': { gridColumn: '1 / -1', color: theme.palette.text.secondary },
  '& > [data-tone="good"]': { borderColor: theme.palette.success.main },
  '& > [data-tone="fair"]': { borderColor: theme.palette.warning.main },
  '& > [data-tone="weak"]': { borderColor: theme.palette.error.main },
  '& > [data-tone="good"] > .value': { color: theme.palette.success.main },
  '& > [data-tone="fair"] > .value': { color: theme.palette.warning.main },
  '& > [data-tone="weak"] > .value': { color: theme.palette.error.main },
}))

export const NoteText = styled('div')({ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' })
