import { Box, Button, styled } from '@mui/material'

export const ShellRoot = styled(Box)({
  display: 'flex',
  flexDirection: 'column',
  minHeight: '100dvh',
})

export const BrandButton = styled('button')(({ theme }) => ({
  marginRight: theme.spacing(1),
  padding: 0,
  textAlign: 'left',
  background: 'none',
  border: 0,
  color: 'inherit',
  cursor: 'pointer',
  fontFamily: '"Fraunces", Georgia, serif',
  fontWeight: 550,
  fontSize: '1.15rem',
  letterSpacing: '-0.02em',
  lineHeight: 1.2,
  '&:focus-visible': {
    outline: `2px solid ${theme.palette.primary.main}`,
    outlineOffset: 2,
  },
}))

export const DesktopNavButton = styled(Button, {
  shouldForwardProp: (prop) => prop !== 'active',
})<{ active?: boolean }>(({ theme, active }) => ({
  textTransform: 'none',
  fontWeight: active ? 600 : 500,
  borderBottom: '2px solid',
  borderRadius: 0,
  borderColor: active ? theme.palette.primary.main : 'transparent',
  paddingLeft: theme.spacing(1.5),
  paddingRight: theme.spacing(1.5),
  minWidth: 0,
  color: active ? theme.palette.text.primary : theme.palette.text.secondary,
}))

export const AccountEmail = styled('span')(({ theme }) => ({
  fontFamily: '"IBM Plex Mono", Menlo, monospace',
  fontSize: '0.8rem',
  color: theme.palette.text.secondary,
  maxWidth: 220,
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
}))

export const MainColumn = styled(Box)(({ theme }) => ({
  flex: 1,
  display: 'flex',
  flexDirection: 'column',
  minHeight: 0,
  paddingBottom: `calc(${theme.spacing(9)} + env(safe-area-inset-bottom, 0px))`,
  [theme.breakpoints.up('md')]: {
    paddingBottom: 0,
  },
}))

export const BottomNav = styled('nav')(({ theme }) => ({
  position: 'fixed',
  left: 0,
  right: 0,
  bottom: 0,
  zIndex: theme.zIndex.appBar,
  display: 'grid',
  gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
  gap: 0,
  borderTop: `1px solid ${theme.palette.divider}`,
  background: theme.palette.background.paper,
  paddingBottom: 'env(safe-area-inset-bottom, 0px)',
  [theme.breakpoints.up('md')]: {
    display: 'none',
  },
}))

export const BottomNavButton = styled('button', {
  shouldForwardProp: (prop) => prop !== 'active',
})<{ active?: boolean }>(({ theme, active }) => ({
  appearance: 'none',
  border: 0,
  margin: 0,
  minHeight: 56,
  padding: `${theme.spacing(1)} ${theme.spacing(0.5)}`,
  background: 'transparent',
  color: active ? theme.palette.primary.main : theme.palette.text.secondary,
  fontFamily: '"IBM Plex Mono", Menlo, monospace',
  fontSize: '0.72rem',
  fontWeight: active ? 600 : 500,
  letterSpacing: '0.01em',
  cursor: 'pointer',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  borderTop: `2px solid ${active ? theme.palette.primary.main : 'transparent'}`,
  '&:focus-visible': {
    outline: `2px solid ${theme.palette.primary.main}`,
    outlineOffset: -2,
  },
}))

export const RefreshHint = styled(Box)(({ theme }) => ({
  height: 0,
  overflow: 'hidden',
  display: 'flex',
  alignItems: 'flex-end',
  justifyContent: 'center',
  fontFamily: '"IBM Plex Mono", Menlo, monospace',
  fontSize: '0.75rem',
  color: theme.palette.text.secondary,
  letterSpacing: '0.02em',
  transition: 'height 120ms ease-out',
  '@media (prefers-reduced-motion: reduce)': {
    transition: 'none',
  },
}))
