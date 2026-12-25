import type * as React from 'react'
import { createRoute, useNavigate } from '@tanstack/react-router'
import * as v from 'valibot'

import { useAuth } from '../auth/AuthProvider'
import type { MoonshotSection } from '../components/moonshot/MoonshotFrame'
import { projectPhaseSchema, projectStatusSchema } from '../data/moonshotSchemas'
import { MAX_COMPARED } from '../data/moonshotViews'
import { optionalSearchParam } from '../data/schemas'
import { MoonshotActivityPage } from '../pages/MoonshotActivityPage'
import { MoonshotAgentsPage } from '../pages/MoonshotAgentsPage'
import { MoonshotDiscoveryPage } from '../pages/MoonshotDiscoveryPage'
import { MoonshotProjectPage } from '../pages/MoonshotProjectPage'
import { MoonshotProposalsPage } from '../pages/MoonshotProposalsPage'
import { MoonshotResearchPage } from '../pages/MoonshotResearchPage'
import { MoonshotResearchRunPage } from '../pages/MoonshotResearchRunPage'
import { MoonshotWatchlistPage } from '../pages/MoonshotWatchlistPage'
import { rootRoute } from './root'

const SECTION_PATHS = {
  discovery: '/moonshot',
  research: '/moonshot/research',
  watchlist: '/moonshot/watchlist',
  proposals: '/moonshot/proposals',
  agents: '/moonshot/agents',
  activity: '/moonshot/activity',
} as const satisfies Record<MoonshotSection, string>

/** Session and navigation that every Moonshot page needs. */
function useMoonshotRoute(redirect: string) {
  const { user, isLoading } = useAuth()
  const navigate = useNavigate()
  const userId = !isLoading && user !== null ? user.uid : null
  return {
    session: { signedIn: userId !== null, userId },
    frame: {
      signedIn: userId !== null,
      onSectionChange: (section: MoonshotSection) => {
        void navigate({ to: SECTION_PATHS[section] })
      },
      onLoginClick: () => {
        void navigate({ to: '/login', search: { redirect } })
      },
    },
    onProjectOpen: (projectId: string) => {
      void navigate({ to: '/moonshot/projects/$projectId', params: { projectId } })
    },
    onResearchOpen: (runId: string) => {
      void navigate({ to: '/moonshot/research/$runId', params: { runId } })
    },
  }
}

const searchText = optionalSearchParam(v.pipe(v.string(), v.minLength(1), v.maxLength(80)))

const discoverySearchSchema = v.object({
  status: optionalSearchParam(projectStatusSchema),
  phase: optionalSearchParam(projectPhaseSchema),
  narrative: searchText,
  chain: searchText,
  compare: optionalSearchParam(
    v.pipe(v.array(v.pipe(v.string(), v.minLength(1))), v.maxLength(MAX_COMPARED)),
  ),
})

const DiscoveryRoute: React.FunctionComponent = () => {
  const { session, frame, onProjectOpen } = useMoonshotRoute('/moonshot')
  const navigate = useNavigate()
  const { compare, ...filter } = moonshotDiscoveryRoute.useSearch()
  return (
    <MoonshotDiscoveryPage
      {...frame}
      {...session}
      filter={filter}
      compared={compare ?? []}
      onFilterChange={(next) => {
        void navigate({ to: '/moonshot', search: { ...next, compare }, resetScroll: false })
      }}
      onComparedChange={(ids) => {
        void navigate({
          to: '/moonshot',
          search: { ...filter, compare: ids.length === 0 ? undefined : ids },
          resetScroll: false,
        })
      }}
      onProjectOpen={onProjectOpen}
    />
  )
}

export const moonshotDiscoveryRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/moonshot',
  validateSearch: (search: Record<string, unknown>) => v.parse(discoverySearchSchema, search),
  component: DiscoveryRoute,
})

const ProjectRoute: React.FunctionComponent = () => {
  const { projectId } = moonshotProjectRoute.useParams()
  const { session, frame, onProjectOpen, onResearchOpen } = useMoonshotRoute(
    `/moonshot/projects/${projectId}`,
  )
  return (
    <MoonshotProjectPage
      {...frame}
      {...session}
      projectId={projectId}
      onBack={() => frame.onSectionChange('discovery')}
      onProjectOpen={onProjectOpen}
      onResearchOpen={onResearchOpen}
    />
  )
}

export const moonshotProjectRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/moonshot/projects/$projectId',
  component: ProjectRoute,
})

const ResearchRoute: React.FunctionComponent = () => {
  const { frame, onResearchOpen } = useMoonshotRoute(SECTION_PATHS.research)
  return <MoonshotResearchPage {...frame} onResearchOpen={onResearchOpen} />
}

export const moonshotResearchRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/moonshot/research',
  component: ResearchRoute,
})

const ResearchRunRoute: React.FunctionComponent = () => {
  const { runId } = moonshotResearchRunRoute.useParams()
  const { session, frame, onProjectOpen, onResearchOpen } = useMoonshotRoute(
    `/moonshot/research/${runId}`,
  )
  return (
    <MoonshotResearchRunPage
      {...frame}
      {...session}
      runId={runId}
      onBack={() => frame.onSectionChange('research')}
      onProjectOpen={onProjectOpen}
      onResearchOpen={onResearchOpen}
    />
  )
}

export const moonshotResearchRunRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/moonshot/research/$runId',
  component: ResearchRunRoute,
})

const WatchlistRoute: React.FunctionComponent = () => {
  const { session, frame, onProjectOpen } = useMoonshotRoute(SECTION_PATHS.watchlist)
  return <MoonshotWatchlistPage {...frame} {...session} onProjectOpen={onProjectOpen} />
}

export const moonshotWatchlistRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/moonshot/watchlist',
  component: WatchlistRoute,
})

const ProposalsRoute: React.FunctionComponent = () => {
  const { session, frame, onProjectOpen, onResearchOpen } = useMoonshotRoute(
    SECTION_PATHS.proposals,
  )
  return (
    <MoonshotProposalsPage
      {...frame}
      {...session}
      onProjectOpen={onProjectOpen}
      onResearchOpen={onResearchOpen}
    />
  )
}

export const moonshotProposalsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/moonshot/proposals',
  component: ProposalsRoute,
})

const AgentsRoute: React.FunctionComponent = () => {
  const { frame } = useMoonshotRoute(SECTION_PATHS.agents)
  return <MoonshotAgentsPage {...frame} />
}

export const moonshotAgentsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/moonshot/agents',
  component: AgentsRoute,
})

const ActivityRoute: React.FunctionComponent = () => {
  const { frame, onProjectOpen } = useMoonshotRoute(SECTION_PATHS.activity)
  return <MoonshotActivityPage {...frame} onProjectOpen={onProjectOpen} />
}

export const moonshotActivityRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/moonshot/activity',
  component: ActivityRoute,
})
