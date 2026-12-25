import * as v from 'valibot'
import { describe, expect, it } from 'vitest'

import { agentOverviews } from './moonshotAgents'
import { moonshotProjectSchema, type MoonshotProject } from './moonshotSchemas'
import {
  availableActions,
  filterProjects,
  groupByTradability,
  groupStatements,
  isStalled,
  keyTopics,
  MAX_COMPARED,
  proposalStatusAt,
  researchProgress,
  riskWarning,
  safeHref,
  toggleCompared,
} from './moonshotViews'

const project = (fields: Partial<MoonshotProject> = {}): MoonshotProject => ({
  id: 'p1',
  canonicalId: 'web:acme.example',
  name: 'Acme',
  description: 'd',
  socialUrls: [],
  narratives: ['ai-agents'],
  chains: ['base'],
  projectPhase: 'TESTNET',
  status: 'PENDING_REVIEW',
  statusChangedBy: 'agent',
  watchlisted: false,
  activeResearchRunId: null,
  createdAt: '2026-12-25T08:00:00.000Z',
  updatedAt: '2026-12-25T08:00:00.000Z',
  lastDiscoveredAt: '2026-12-25T08:00:00.000Z',
  ...fields,
})

describe('moonshot schemas', () => {
  it('reads a project without scores and keeps them missing', () => {
    const parsed = v.parse(moonshotProjectSchema, project())
    expect(parsed.investmentScore).toBeUndefined()
  })

  it('refuses an unknown status instead of showing it', () => {
    expect(v.safeParse(moonshotProjectSchema, { ...project(), status: 'MOON' }).success).toBe(false)
  })
})

describe('groupByTradability', () => {
  it('keeps projects without a token apart and puts the best score first', () => {
    const { tradable, notTradable } = groupByTradability([
      project({ id: 'none', projectPhase: 'EARLY_TRADABLE' }),
      project({ id: 'low', projectPhase: 'ESTABLISHED', investmentScore: 40 }),
      project({ id: 'high', projectPhase: 'NEWLY_LAUNCHED', investmentScore: 67 }),
      project({ id: 'testnet', projectPhase: 'TESTNET', investmentScore: 77 }),
    ])
    expect(tradable.map((row) => row.id)).toEqual(['high', 'low', 'none'])
    expect(notTradable.map((row) => row.id)).toEqual(['testnet'])
  })
})

describe('filterProjects', () => {
  const rows = [
    project(),
    project({ id: 'p2', status: 'REJECTED' }),
    project({ id: 'p3', chains: ['solana'] }),
  ]
  const ids = (filter: Parameters<typeof filterProjects>[1]) =>
    filterProjects(rows, filter).map((row) => row.id)

  it('hides rejected projects until they are asked for', () => {
    expect(ids({})).toEqual(['p1', 'p3'])
    expect(ids({ status: 'REJECTED' })).toEqual(['p2'])
  })

  it('combines filters', () => {
    expect(ids({ chain: 'solana', narrative: 'ai-agents' })).toEqual(['p3'])
    expect(ids({ chain: 'solana', phase: 'ESTABLISHED' })).toEqual([])
  })
})

describe('toggleCompared', () => {
  it('adds, removes and stops at the limit', () => {
    expect(toggleCompared([], 'a')).toEqual(['a'])
    expect(toggleCompared(['a', 'b'], 'a')).toEqual(['b'])
    const full = Array.from({ length: MAX_COMPARED }, (_, index) => String(index))
    expect(toggleCompared(full, 'x')).toEqual(full)
  })
})

describe('availableActions', () => {
  it('offers approval once, then further research', () => {
    expect(availableActions(project())).toEqual({ approve: true, requestMore: false, reject: true })
    const active = project({ status: 'RESEARCH', activeResearchRunId: 'res_1' })
    expect(availableActions(active)).toEqual({ approve: false, requestMore: false, reject: true })
    const done = project({ lastResearchedAt: '2026-12-25T09:00:00.000Z' })
    expect(availableActions(done)).toMatchObject({ approve: false, requestMore: true })
  })
})

describe('warnings and progress', () => {
  it('warns about a high or rising risk only', () => {
    expect(riskWarning(project({ riskScore: 80 }))).toMatch(/80/)
    expect(riskWarning(project({ riskScore: 50, scoreChange: { risk: 15 } }))).toMatch(/rose by 15/)
    expect(riskWarning(project({ riskScore: 50 }))).toBeNull()
    expect(riskWarning(project())).toBeNull()
  })

  it('marks a run without activity', () => {
    const run = { status: 'RUNNING' as const, lastActivityAt: '2026-12-25T08:00:00.000Z' }
    expect(isStalled(run, new Date('2026-12-25T10:00:00.000Z'))).toBe(false)
    expect(isStalled(run, new Date('2026-12-25T11:30:00.000Z'))).toBe(true)
  })

  it('never shows partial research as complete', () => {
    expect(researchProgress({ status: 'PARTIAL', coveredCategories: ['TEAM', 'OTHER'] })).toBe(10)
    expect(researchProgress({ status: 'COMPLETED', coveredCategories: [] })).toBe(100)
  })

  it('shows a proposal as expired after its deadline', () => {
    const open = { status: 'PENDING_APPROVAL' as const, expiresAt: '2026-12-26T08:00:00.000Z' }
    expect(proposalStatusAt(open, new Date('2026-12-25T08:00:00.000Z'))).toBe('PENDING_APPROVAL')
    expect(proposalStatusAt(open, new Date('2026-12-27T08:00:00.000Z'))).toBe('EXPIRED')
    const approved = { ...open, status: 'APPROVED' as const }
    expect(proposalStatusAt(approved, new Date('2026-12-27T08:00:00.000Z'))).toBe('APPROVED')
  })
})

describe('statements', () => {
  const base = {
    projectId: 'p1',
    runId: 'disc_1',
    classification: 'FACT' as const,
    sourceIds: [],
    observedAt: '2026-12-25T08:00:00.000Z',
    createdAt: '2026-12-25T08:00:00.000Z',
  }
  const groups = groupStatements(
    [
      { ...base, id: 'o1', kind: 'TEAM', statement: 'Public team', sentiment: 'POSITIVE' },
      { ...base, id: 'o2', kind: 'OPEN_QUESTION', statement: 'Who?', sentiment: 'NEGATIVE' },
    ],
    [],
  )

  it('keeps open questions apart from arguments', () => {
    expect(groups.positive.map((row) => row.id)).toEqual(['o1'])
    expect(groups.negative).toEqual([])
    expect(groups.openQuestions.map((row) => row.id)).toEqual(['o2'])
  })

  it('lists topics without data', () => {
    const topics = keyTopics(groups)
    expect(topics.find((row) => row.label === 'Team')?.latest?.id).toBe('o1')
    expect(topics.find((row) => row.label === 'Token unlocks')?.latest).toBeNull()
  })
})

describe('safeHref', () => {
  it('links web addresses only', () => {
    expect(safeHref('https://acme.example')).toBe('https://acme.example')
    expect(safeHref('javascript:alert(1)')).toBeUndefined()
  })
})

describe('agentOverviews', () => {
  it('lists all roles without inventing runs', () => {
    const agents = agentOverviews({ discovery: [], research: [], agents: [], unreadable: 0 })
    expect(agents).toHaveLength(8)
    expect(agents.every((agent) => agent.runs.length === 0)).toBe(true)
    expect(agents.find((agent) => agent.id === 'execution')?.enabled).toBe(false)
  })
})
