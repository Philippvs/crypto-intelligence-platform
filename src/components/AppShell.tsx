import type * as React from 'react'
import { AppBar, Box, Button, Container, Toolbar, Typography } from '@mui/material'

export type AppShellNav = 'intelligence' | 'setups' | 'exchanges' | 'paperTrading'

export type AppShellProps = {
  title: string
  email: string | null
  activeNav: AppShellNav
  onHomeClick: () => void
  onSetupsClick: () => void
  onExchangesClick: () => void
  onPaperTradingClick: () => void
  onLoginClick: () => void
  onSignOutClick: () => void
  children: React.ReactNode
}

export const AppShell: React.FunctionComponent<AppShellProps> = ({
  title,
  email,
  activeNav,
  onHomeClick,
  onSetupsClick,
  onExchangesClick,
  onPaperTradingClick,
  onLoginClick,
  onSignOutClick,
  children,
}) => {
  const navButtonSx = (active: boolean) => ({
    textTransform: 'none' as const,
    fontWeight: active ? 600 : 500,
    borderBottom: 2,
    borderRadius: 0,
    borderColor: active ? 'primary.main' : 'transparent',
    px: 1.5,
    minWidth: 0,
  })

  return (
    <Box sx={{ minHeight: '100vh' }}>
      <AppBar
        position="sticky"
        elevation={0}
        color="transparent"
        sx={{
          borderBottom: 1,
          borderColor: 'divider',
          color: 'text.primary',
          bgcolor: 'background.default',
          zIndex: (theme) => theme.zIndex.appBar,
        }}
      >
        <Toolbar sx={{ gap: 1, minHeight: 56, flexWrap: 'wrap' }}>
          <Typography
            variant="h6"
            component="button"
            type="button"
            onClick={onHomeClick}
            sx={{
              mr: 1,
              textAlign: 'left',
              background: 'none',
              border: 0,
              color: 'inherit',
              cursor: 'pointer',
              fontFamily: '"Fraunces", Georgia, serif',
              fontWeight: 550,
              letterSpacing: '-0.02em',
            }}
          >
            {title}
          </Typography>
          <Button
            type="button"
            color="inherit"
            onClick={onHomeClick}
            aria-current={activeNav === 'intelligence' ? 'page' : undefined}
            sx={navButtonSx(activeNav === 'intelligence')}
          >
            Intelligence
          </Button>
          <Button
            type="button"
            color="inherit"
            onClick={onSetupsClick}
            aria-current={activeNav === 'setups' ? 'page' : undefined}
            sx={navButtonSx(activeNav === 'setups')}
          >
            Setups
          </Button>
          <Button
            type="button"
            color="inherit"
            onClick={onExchangesClick}
            aria-current={activeNav === 'exchanges' ? 'page' : undefined}
            sx={navButtonSx(activeNav === 'exchanges')}
          >
            Exchanges
          </Button>
          <Button
            type="button"
            color="inherit"
            onClick={onPaperTradingClick}
            aria-current={activeNav === 'paperTrading' ? 'page' : undefined}
            sx={navButtonSx(activeNav === 'paperTrading')}
          >
            Paper
          </Button>
          <Box sx={{ flexGrow: 1 }} />
          {email ? (
            <>
              <Typography
                variant="body2"
                sx={{ fontFamily: '"IBM Plex Mono", monospace', color: 'text.secondary' }}
              >
                {email}
              </Typography>
              <Button type="button" color="inherit" onClick={onSignOutClick}>
                Sign out
              </Button>
            </>
          ) : (
            <Button type="button" color="inherit" onClick={onLoginClick}>
              Sign in
            </Button>
          )}
        </Toolbar>
      </AppBar>
      <Container maxWidth="xl" sx={{ py: { xs: 3, md: 5 } }}>
        {children}
      </Container>
    </Box>
  )
}
