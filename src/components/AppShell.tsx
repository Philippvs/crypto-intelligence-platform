import type * as React from 'react'
import { AppBar, Box, Button, Container, Toolbar, useMediaQuery } from '@mui/material'
import { useTheme } from '@mui/material/styles'

import {
  AccountEmail,
  BottomNav,
  BottomNavButton,
  BrandButton,
  DesktopNavButton,
  MainColumn,
  ShellRoot,
} from './AppShell.styles'
import { PullToRefresh } from './PullToRefresh'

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
  onRefresh: () => Promise<void>
  children: React.ReactNode
}

const NAV_ITEMS: ReadonlyArray<{
  id: AppShellNav
  label: string
  onNavigate: keyof Pick<
    AppShellProps,
    'onHomeClick' | 'onSetupsClick' | 'onExchangesClick' | 'onPaperTradingClick'
  >
}> = [
  { id: 'intelligence', label: 'Intelligence', onNavigate: 'onHomeClick' },
  { id: 'setups', label: 'Setups', onNavigate: 'onSetupsClick' },
  { id: 'exchanges', label: 'Exchanges', onNavigate: 'onExchangesClick' },
  { id: 'paperTrading', label: 'Paper', onNavigate: 'onPaperTradingClick' },
]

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
  onRefresh,
  children,
}) => {
  const theme = useTheme()
  const isMobile = useMediaQuery(theme.breakpoints.down('md'))
  const handlers = {
    onHomeClick,
    onSetupsClick,
    onExchangesClick,
    onPaperTradingClick,
  } as const

  return (
    <ShellRoot>
      <AppBar
        position="sticky"
        elevation={0}
        color="transparent"
        sx={{
          borderBottom: 1,
          borderColor: 'divider',
          color: 'text.primary',
          bgcolor: 'background.paper',
          zIndex: (t) => t.zIndex.appBar,
        }}
      >
        <Toolbar
          sx={{
            gap: 1,
            minHeight: 56,
            px: { xs: 1.5, md: 2 },
            pt: 'env(safe-area-inset-top, 0px)',
          }}
        >
          <BrandButton type="button" onClick={onHomeClick}>
            {title}
          </BrandButton>

          <Box
            sx={{
              display: { xs: 'none', md: 'flex' },
              alignItems: 'center',
              gap: 0.5,
              minWidth: 0,
            }}
          >
            {NAV_ITEMS.map((item) => (
              <DesktopNavButton
                key={item.id}
                type="button"
                color="inherit"
                active={activeNav === item.id}
                aria-current={activeNav === item.id ? 'page' : undefined}
                onClick={handlers[item.onNavigate]}
              >
                {item.label}
              </DesktopNavButton>
            ))}
          </Box>

          <Box sx={{ flexGrow: 1 }} />

          {email ? (
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, minWidth: 0 }}>
              {!isMobile ? <AccountEmail title={email}>{email}</AccountEmail> : null}
              <Button type="button" color="inherit" onClick={onSignOutClick} sx={{ flexShrink: 0 }}>
                Sign out
              </Button>
            </Box>
          ) : (
            <Button type="button" color="inherit" onClick={onLoginClick} sx={{ flexShrink: 0 }}>
              Sign in
            </Button>
          )}
        </Toolbar>
      </AppBar>

      <MainColumn>
        <PullToRefresh onRefresh={onRefresh}>
          <Container
            maxWidth="xl"
            sx={{
              py: { xs: 2.5, md: 4 },
              px: { xs: 1.5, sm: 2, md: 3 },
              width: '100%',
            }}
          >
            {children}
          </Container>
        </PullToRefresh>
      </MainColumn>

      <BottomNav aria-label="Primary">
        {NAV_ITEMS.map((item) => (
          <BottomNavButton
            key={item.id}
            type="button"
            active={activeNav === item.id}
            aria-current={activeNav === item.id ? 'page' : undefined}
            onClick={handlers[item.onNavigate]}
          >
            {item.label}
          </BottomNavButton>
        ))}
      </BottomNav>
    </ShellRoot>
  )
}
