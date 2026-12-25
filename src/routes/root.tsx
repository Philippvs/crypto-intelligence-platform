import type * as React from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Outlet, createRootRoute, useNavigate, useRouterState } from '@tanstack/react-router'

import { useAuth } from '../auth/AuthProvider'
import { AppShell, type AppShellNav } from '../components/AppShell'
import { useSignOut } from '../hooks/useSignOut'

function navFromPathname(pathname: string): AppShellNav {
  if (pathname === '/setups' || pathname.startsWith('/setups/')) return 'setups'
  if (pathname === '/exchanges' || pathname.startsWith('/exchanges/')) return 'exchanges'
  if (pathname === '/paper-trading' || pathname.startsWith('/paper-trading/')) return 'paperTrading'
  if (pathname === '/moonshot' || pathname.startsWith('/moonshot/')) return 'moonshot'
  if (pathname === '/connect/chatgpt') return 'chatGpt'
  return 'intelligence'
}

const RootRoute: React.FunctionComponent = () => {
  const { user } = useAuth()
  const navigate = useNavigate()
  const pathname = useRouterState({ select: (state) => state.location.pathname })
  const signOut = useSignOut()
  const queryClient = useQueryClient()
  const activeNav = navFromPathname(pathname)

  return (
    <AppShell
      title="Tenor"
      email={user?.email ?? null}
      activeNav={activeNav}
      onHomeClick={() => {
        void navigate({ to: '/', resetScroll: false })
      }}
      onSetupsClick={() => {
        void navigate({ to: '/setups', resetScroll: false })
      }}
      onExchangesClick={() => {
        void navigate({ to: '/exchanges', resetScroll: false })
      }}
      onChatGptClick={() => {
        void navigate({ to: '/connect/chatgpt', search: {}, resetScroll: false })
      }}
      onPaperTradingClick={() => {
        void navigate({ to: '/paper-trading', search: {}, resetScroll: false })
      }}
      onMoonshotClick={() => {
        void navigate({ to: '/moonshot', search: {}, resetScroll: false })
      }}
      onLoginClick={() => {
        void navigate({ to: '/login' })
      }}
      onSignOutClick={() => {
        signOut.mutate(undefined, {
          onSuccess: () => {
            void navigate({ to: '/' })
          },
        })
      }}
      onRefresh={async () => {
        await queryClient.invalidateQueries()
      }}
    >
      <Outlet />
    </AppShell>
  )
}

export const rootRoute = createRootRoute({
  component: RootRoute,
})
