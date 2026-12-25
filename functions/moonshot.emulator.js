/**
 * Moonshot Lab against the Firestore emulator: `pnpm test:emulator`.
 * Not named *.test.js, because `npm test` runs without an emulator.
 */
import assert from 'node:assert/strict'
import http from 'node:http'
import test, { after, before } from 'node:test'

import { deleteApp, initializeApp } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'

import { createMoonshotContext } from './lib/domain/moonshot/createMoonshotContext.js'
import {
  approveProjectForResearch,
  decideProposal,
  requireApprover,
} from './lib/domain/moonshot/decisions.js'
import { handleMcpHttpRequest } from './lib/mcp/handler.js'
import {
  ADMIN,
  connectMcp,
  discoverProject,
  discoveryEnd,
  projectInput,
  proposalInput,
  researchEnd,
  researchProject,
  silentDispatcher,
  VISITOR,
} from './moonshot.testkit.js'

const HOST = process.env.FIRESTORE_EMULATOR_HOST
const PROJECT = process.env.GCLOUD_PROJECT
assert.ok(HOST && PROJECT, 'Run this file with `pnpm test:emulator`')
const DOCUMENTS = `projects/${PROJECT}/databases/(default)/documents`
const TOKEN = 'emulator-test-token'

let app
let ctx
let mcp

async function clearDatabase() {
  await fetch(`http://${HOST}/emulator/v1/${DOCUMENTS}`, { method: 'DELETE' })
  const db = getFirestore()
  await db.collection('users').doc(ADMIN).set({ role: 'admin' })
  await db.collection('users').doc(VISITOR).set({ role: 'user' })
}

before(async () => {
  app = initializeApp({ projectId: PROJECT })
  ctx = createMoonshotContext()
  mcp = await connectMcp(ctx)
})

after(async () => {
  await mcp.close()
  await deleteApp(app)
})

test('the whole workflow is stored in Firestore', async () => {
  await clearDatabase()
  const { runId, projectId, tokenId } = await discoverProject(mcp)
  await mcp.call(
    'complete_moonshot_discovery_run',
    discoveryEnd(runId, {}, { topInvestmentCandidates: [projectId] }),
  )
  await assert.rejects(requireApprover(ctx, VISITOR), (error) => error.code === 'FORBIDDEN')

  // Two tabs, one click each.
  const approvals = await Promise.all(
    [1, 2].map(() => approveProjectForResearch(ctx, silentDispatcher, ADMIN, { projectId })),
  )
  assert.equal(approvals[0].run.id, approvals[1].run.id)
  assert.equal((await ctx.store.list('moonshotResearchRuns')).length, 1)
  assert.equal((await ctx.store.list('moonshotDecisions')).length, 1)

  const research = await researchProject(mcp, projectId)
  const { proposal } = await mcp.call(
    'create_investment_proposal',
    proposalInput(research.runId, tokenId),
  )
  const { run } = await mcp.call('complete_moonshot_research', researchEnd(research.runId))
  assert.equal(run.status, 'COMPLETED')
  assert.equal(run.findingsCount, 10)

  // The hash must survive the round trip through Firestore.
  const decision = {
    proposalId: proposal.id,
    version: proposal.version,
    parametersHash: proposal.parametersHash,
    decision: 'APPROVE',
  }
  const decided = await Promise.all([1, 2].map(() => decideProposal(ctx, ADMIN, decision)))
  assert.deepEqual(
    decided.map((row) => row.status),
    ['APPROVED', 'APPROVED'],
  )
  assert.equal((await ctx.store.list('moonshotDecisions')).length, 2)

  const details = await mcp.call('get_moonshot_project', { projectId })
  assert.equal(details.project.status, 'HIGH_PRIORITY')
  assert.equal(details.scoreHistory.length, 2)
  assert.equal(details.tokens.length, 1)
})

test('parallel calls neither duplicate runs nor projects', async () => {
  await clearDatabase()
  const starts = await Promise.all(
    [1, 2, 3].map(() => mcp.call('start_moonshot_discovery_run', { idempotencyKey: 'daily' })),
  )
  assert.equal(new Set(starts.map((start) => start.runId)).size, 1)
  const { runId } = starts[0]
  const saved = await Promise.all(
    [1, 2, 3].map(() => mcp.call('upsert_moonshot_project', projectInput(runId))),
  )
  assert.equal(new Set(saved.map((row) => row.projectId)).size, 1)
  assert.equal((await ctx.store.list('moonshotProjects')).length, 1)
  const run = await ctx.store.get('moonshotDiscoveryRuns', runId)
  assert.equal(run.projectsDiscovered, 1)
})

test('the HTTP endpoint needs the token before it touches any data', async () => {
  await clearDatabase()
  const server = http.createServer((req, res) => {
    void handleMcpHttpRequest(req, res, { expectedBearerToken: TOKEN, deps: { moonshot: ctx } })
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const callStart = (authorization) =>
    fetch(`http://127.0.0.1:${server.address().port}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        ...(authorization === undefined ? {} : { Authorization: authorization }),
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: { name: 'start_moonshot_discovery_run', arguments: {} },
      }),
    })
  try {
    assert.equal((await callStart(undefined)).status, 401)
    assert.equal((await callStart('Bearer wrong')).status, 401)
    assert.equal((await ctx.store.list('moonshotDiscoveryRuns')).length, 0)
    const response = await callStart(`Bearer ${TOKEN}`)
    assert.equal(response.status, 200)
    const { result } = await response.json()
    assert.equal(result.structuredContent.persisted, true)
    assert.equal((await ctx.store.list('moonshotDiscoveryRuns')).length, 1)
  } finally {
    await new Promise((resolve) => server.close(resolve))
  }
})

/** The emulator accepts unsigned ID tokens; security rules apply as in production. */
function unsignedToken(uid) {
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url')
  const claims = {
    sub: uid,
    user_id: uid,
    aud: PROJECT,
    iss: `https://securetoken.google.com/${PROJECT}`,
    iat: Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + 3600,
    firebase: { sign_in_provider: 'password', identities: {} },
  }
  return `${encode({ alg: 'none', typ: 'JWT' })}.${encode(claims)}.`
}

test('security rules: clients read results, but write nothing', async () => {
  await clearDatabase()
  await discoverProject(mcp)
  const [project] = await ctx.store.list('moonshotProjects')
  const [key] = await ctx.store.list('moonshotProjectKeys')
  const request = async (path, uid, init = {}) => {
    const headers = uid === null ? {} : { Authorization: `Bearer ${unsignedToken(uid)}` }
    const response = await fetch(`http://${HOST}/v1/${DOCUMENTS}/${path}`, {
      ...init,
      headers: { 'Content-Type': 'application/json', ...headers },
    })
    return response.status
  }
  const write = (fields) => ({ method: 'PATCH', body: JSON.stringify({ fields }) })
  const projectPath = `moonshotProjects/${project.id}`

  assert.equal(await request(projectPath, VISITOR), 200)
  assert.equal(await request(projectPath, null), 403)
  assert.equal(await request(`moonshotProjectKeys/${key.id}`, ADMIN), 403)
  const approved = write({ status: { stringValue: 'APPROVED' } })
  for (const name of ['moonshotProjects', 'moonshotProposals', 'moonshotDecisions']) {
    assert.equal(await request(`${name}/forged`, ADMIN, approved), 403, name)
  }
  assert.equal(await request(projectPath, ADMIN, { method: 'DELETE' }), 403)
  // The role decides about approvals, so nobody may raise their own.
  const admin = write({ role: { stringValue: 'admin' } })
  assert.equal(await request(`users/${VISITOR}`, VISITOR, admin), 403)
  assert.equal(await request('users/new-user', 'new-user', admin), 403)
})
