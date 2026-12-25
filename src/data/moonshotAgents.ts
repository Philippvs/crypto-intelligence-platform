import type { MoonshotRuns } from './moonshotApi'
import type { RunStatus } from './moonshotSchemas'

export type AgentRunRow = {
  id: string
  status: RunStatus
  task: string
  startedAt: string
  lastActivityAt: string
  completedAt?: string | undefined
  result?: string | undefined
  errors: string[]
}

export type AgentOverview = {
  id: string
  name: string
  purpose: string
  enabled: boolean
  runs: AgentRunRow[]
}

/** Same roles as functions/src/domain/moonshot/catalog.ts. */
const AGENTS: ReadonlyArray<Omit<AgentOverview, 'runs'>> = [
  {
    id: 'discovery',
    name: 'Discovery Agent',
    purpose: 'Finds new projects and updates known ones.',
    enabled: true,
  },
  {
    id: 'research',
    name: 'Research Agent',
    purpose: 'Runs the due diligence you approved.',
    enabled: true,
  },
  {
    id: 'technology',
    name: 'Technology Agent',
    purpose: 'Reviews code, architecture and security inside a research run.',
    enabled: true,
  },
  {
    id: 'onchain',
    name: 'On-Chain Agent',
    purpose: 'Reviews holders, contracts and usage inside a research run.',
    enabled: true,
  },
  {
    id: 'market',
    name: 'Market Agent',
    purpose: 'Reviews liquidity, valuation and competition inside a research run.',
    enabled: true,
  },
  {
    id: 'investment',
    name: 'Investment Agent',
    purpose: 'Writes the thesis and the proposal inside a research run.',
    enabled: true,
  },
  {
    id: 'monitoring',
    name: 'Monitoring Agent',
    purpose: 'Checks watched projects for changes.',
    enabled: true,
  },
  {
    id: 'execution',
    name: 'Execution Agent',
    purpose: 'Not available. This app cannot place transactions.',
    enabled: false,
  },
]

export function agentOverviews(runs: MoonshotRuns): AgentOverview[] {
  const runsOf = (id: string): AgentRunRow[] => {
    if (id === 'discovery') {
      return runs.discovery.map((run) => ({
        ...run,
        task: 'Find new projects and update known ones',
        result: run.summary,
      }))
    }
    if (id === 'research') {
      return runs.research.map((run) => ({
        ...run,
        task: `Research ${run.projectName}`,
        startedAt: run.startedAt ?? run.requestedAt,
        result: run.investmentThesis,
      }))
    }
    return runs.agents.filter((run) => run.agentId === id)
  }
  return AGENTS.map((agent) => ({ ...agent, runs: runsOf(agent.id) }))
}
