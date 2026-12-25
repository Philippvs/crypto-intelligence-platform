import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  where,
  type QueryConstraint,
} from 'firebase/firestore'
import { httpsCallable } from 'firebase/functions'
import * as v from 'valibot'

import { firebaseFunctions, firestore } from '../firebase'
import {
  agentRunSchema,
  discoveryRunSchema,
  investmentProposalSchema,
  moonshotActivitySchema,
  moonshotDecisionSchema,
  moonshotFindingSchema,
  moonshotObservationSchema,
  moonshotProjectSchema,
  moonshotScoreSchema,
  moonshotSourceSchema,
  moonshotTokenSchema,
  researchReportSchema,
  researchRunSchema,
  type AgentRun,
  type DiscoveryRun,
  type InvestmentProposal,
  type MoonshotActivity,
  type MoonshotDecision,
  type MoonshotFinding,
  type MoonshotObservation,
  type MoonshotProject,
  type MoonshotScore,
  type MoonshotSource,
  type MoonshotToken,
  type ResearchReport,
  type ResearchRun,
} from './moonshotSchemas'
import { userRoleSchema } from './schemas'

/** `unreadable` counts documents that do not match the schema, so the page can say so. */
export type Listing<Row> = { rows: Row[]; unreadable: number }

async function listDocuments<Schema extends v.GenericSchema>(
  name: string,
  schema: Schema,
  ...constraints: QueryConstraint[]
): Promise<Listing<v.InferOutput<Schema>>> {
  const snapshot = await getDocs(query(collection(firestore, name), ...constraints))
  const rows: Array<v.InferOutput<Schema>> = []
  for (const row of snapshot.docs) {
    const parsed = v.safeParse(schema, row.data())
    if (parsed.success) rows.push(parsed.output)
  }
  return { rows, unreadable: snapshot.size - rows.length }
}

async function readDocument<Schema extends v.GenericSchema>(
  name: string,
  id: string,
  schema: Schema,
): Promise<v.InferOutput<Schema> | null> {
  const snapshot = await getDoc(doc(firestore, name, id))
  return snapshot.exists() ? v.parse(schema, snapshot.data()) : null
}

function newestBy<Key extends string>(key: Key) {
  return (a: Record<Key, string>, b: Record<Key, string>): number => b[key].localeCompare(a[key])
}

export async function listMoonshotProjects(): Promise<Listing<MoonshotProject>> {
  const listing = await listDocuments('moonshotProjects', moonshotProjectSchema)
  listing.rows.sort(newestBy('updatedAt'))
  return listing
}

export type MoonshotProjectDetails = {
  project: MoonshotProject
  tokens: MoonshotToken[]
  sources: MoonshotSource[]
  observations: MoonshotObservation[]
  findings: MoonshotFinding[]
  scores: MoonshotScore[]
  researchRuns: ResearchRun[]
  proposals: InvestmentProposal[]
  decisions: MoonshotDecision[]
  unreadable: number
}

export async function getMoonshotProject(
  projectId: string,
): Promise<MoonshotProjectDetails | null> {
  const project = await readDocument('moonshotProjects', projectId, moonshotProjectSchema)
  if (project === null) return null
  const own = where('projectId', '==', projectId)
  const [tokens, sources, observations, findings, scores, researchRuns, proposals, decisions] =
    await Promise.all([
      listDocuments('moonshotTokens', moonshotTokenSchema, own),
      listDocuments('moonshotSources', moonshotSourceSchema, own),
      listDocuments('moonshotObservations', moonshotObservationSchema, own),
      listDocuments('moonshotFindings', moonshotFindingSchema, own),
      listDocuments('moonshotScores', moonshotScoreSchema, own),
      listDocuments('moonshotResearchRuns', researchRunSchema, own),
      listDocuments('moonshotProposals', investmentProposalSchema, own),
      listDocuments('moonshotDecisions', moonshotDecisionSchema, own),
    ])
  return {
    project,
    tokens: tokens.rows.filter((token) => token.supersededByTokenId === undefined),
    sources: sources.rows.sort(newestBy('createdAt')),
    observations: observations.rows.sort(newestBy('createdAt')),
    findings: findings.rows.sort(newestBy('createdAt')),
    scores: scores.rows.sort(newestBy('createdAt')),
    researchRuns: researchRuns.rows.sort(newestBy('requestedAt')),
    proposals: proposals.rows.sort(newestBy('createdAt')),
    decisions: decisions.rows.sort(newestBy('decidedAt')),
    unreadable: [
      tokens,
      sources,
      observations,
      findings,
      scores,
      researchRuns,
      proposals,
      decisions,
    ].reduce((sum, listing) => sum + listing.unreadable, 0),
  }
}

export type MoonshotRuns = {
  discovery: DiscoveryRun[]
  research: ResearchRun[]
  agents: AgentRun[]
  unreadable: number
}

export async function listMoonshotRuns(): Promise<MoonshotRuns> {
  const [discovery, research, agents] = await Promise.all([
    listDocuments(
      'moonshotDiscoveryRuns',
      discoveryRunSchema,
      orderBy('startedAt', 'desc'),
      limit(30),
    ),
    listDocuments(
      'moonshotResearchRuns',
      researchRunSchema,
      orderBy('requestedAt', 'desc'),
      limit(200),
    ),
    listDocuments('moonshotAgentRuns', agentRunSchema, orderBy('startedAt', 'desc'), limit(100)),
  ])
  return {
    discovery: discovery.rows,
    research: research.rows,
    agents: agents.rows,
    unreadable: discovery.unreadable + research.unreadable + agents.unreadable,
  }
}

export type ResearchRunDetails = {
  run: ResearchRun
  findings: MoonshotFinding[]
  sources: MoonshotSource[]
  reports: ResearchReport[]
  scores: MoonshotScore[]
  proposals: InvestmentProposal[]
}

export async function getResearchRun(runId: string): Promise<ResearchRunDetails | null> {
  const run = await readDocument('moonshotResearchRuns', runId, researchRunSchema)
  if (run === null) return null
  const ofRun = where('researchRunId', '==', runId)
  const [findings, sources, reports, scores, proposals] = await Promise.all([
    listDocuments('moonshotFindings', moonshotFindingSchema, ofRun),
    // A finding may rest on a source from an earlier run.
    listDocuments('moonshotSources', moonshotSourceSchema, where('projectId', '==', run.projectId)),
    listDocuments('moonshotResearchReports', researchReportSchema, ofRun),
    listDocuments('moonshotScores', moonshotScoreSchema, where('runId', '==', runId)),
    listDocuments('moonshotProposals', investmentProposalSchema, ofRun),
  ])
  return {
    run,
    findings: findings.rows,
    sources: sources.rows,
    reports: reports.rows.sort((a, b) => b.version - a.version),
    scores: scores.rows.sort(newestBy('createdAt')),
    proposals: proposals.rows.sort(newestBy('createdAt')),
  }
}

export async function listInvestmentProposals(): Promise<Listing<InvestmentProposal>> {
  const listing = await listDocuments('moonshotProposals', investmentProposalSchema)
  listing.rows.sort(newestBy('createdAt'))
  return listing
}

export async function listMoonshotActivity(): Promise<Listing<MoonshotActivity>> {
  return listDocuments(
    'moonshotActivity',
    moonshotActivitySchema,
    orderBy('at', 'desc'),
    limit(200),
  )
}

/** Only hides buttons. The server checks the role again for every decision. */
export async function canDecideMoonshot(userId: string): Promise<boolean> {
  const snapshot = await getDoc(doc(firestore, 'users', userId))
  const role = v.safeParse(userRoleSchema, snapshot.data()?.role)
  return role.success && role.output === 'admin'
}

async function decide(name: string, input: object): Promise<void> {
  await httpsCallable<object, unknown>(firebaseFunctions, name)(input)
}

export type MoonshotDecisionInput =
  | { type: 'approveProject'; projectId: string }
  | { type: 'rejectProject'; projectId: string; reason: string }
  | { type: 'setWatchlist'; projectId: string; watchlisted: boolean }
  | { type: 'requestResearch'; projectId: string; proposalId?: string; question: string }
  | {
      type: 'decideProposal'
      proposalId: string
      version: number
      parametersHash: string
      decision: 'APPROVE' | 'REJECT'
      reason?: string
    }

const decisionFunctions: Readonly<Record<MoonshotDecisionInput['type'], string>> = {
  approveProject: 'approveMoonshotProject',
  rejectProject: 'rejectMoonshotProject',
  setWatchlist: 'setMoonshotWatchlist',
  requestResearch: 'requestMoonshotResearch',
  decideProposal: 'decideMoonshotProposal',
}

export async function submitMoonshotDecision(input: MoonshotDecisionInput): Promise<void> {
  const { type, ...payload } = input
  await decide(decisionFunctions[type], payload)
}
