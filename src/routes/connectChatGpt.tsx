import type * as React from 'react'
import { createRoute, useNavigate } from '@tanstack/react-router'
import * as v from 'valibot'

import { useAuth } from '../auth/AuthProvider'
import { optionalSearchParam } from '../data/schemas'
import { usesEmulators } from '../firebase'
import { ConnectChatGptPage } from '../pages/ConnectChatGptPage'
import { rootRoute } from './root'

const searchSchema = v.object({
  request: optionalSearchParam(v.pipe(v.string(), v.minLength(1), v.maxLength(6000))),
})

const ConnectChatGptRoute: React.FunctionComponent = () => {
  const { user, isLoading } = useAuth()
  const navigate = useNavigate()
  const { request } = connectChatGptRoute.useSearch()
  return (
    <ConnectChatGptPage
      request={request ?? null}
      session={{ loading: isLoading, userId: user?.uid ?? null, email: user?.email ?? null }}
      showDemoLogin={usesEmulators}
      onHomeClick={() => {
        void navigate({ to: '/' })
      }}
      onAnswered={(redirectTo) => {
        window.location.assign(redirectTo)
      }}
    />
  )
}

export const connectChatGptRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/connect/chatgpt',
  validateSearch: (search: Record<string, unknown>) => v.parse(searchSchema, search),
  component: ConnectChatGptRoute,
})
