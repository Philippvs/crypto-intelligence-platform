import assert from 'node:assert/strict'
import { test } from 'node:test'

import { seedMoonshotDemo } from './moonshot.demo.js'
import { ADMIN, createMemoryStore } from './moonshot.testkit.js'

async function seed() {
  const store = createMemoryStore()
  let counter = 0
  const ids = await seedMoonshotDemo({
    store,
    userId: ADMIN,
    createId: () => `id-${(counter += 1)}`,
    now: new Date('2026-12-25T12:00:00.000Z'),
  })
  return { store, ids }
}

test('demo data: every state the app can show is present', async () => {
  const { store, ids } = await seed()
  const status = async (id) => (await store.get('moonshotProjects', id)).status
  assert.equal(await status(ids.stackmesh), 'DISCOVERED')
  assert.equal(await status(ids.paylet), 'WATCHLIST')
  assert.equal(await status(ids.cipherfold), 'RESEARCH')
  assert.equal(await status(ids.gridlane), 'WATCHLIST')
  assert.equal(await status(ids.veridion), 'HIGH_PRIORITY')
  assert.equal(await status(ids.oraclebay), 'RISK_ALERT')
  assert.equal(await status(ids.moonpup), 'REJECTED')

  const statuses = async (name) =>
    [...new Set((await store.list(name)).map((row) => row.status))].sort()
  assert.deepEqual(await statuses('moonshotDiscoveryRuns'), ['COMPLETED', 'FAILED', 'PARTIAL'])
  assert.deepEqual(await statuses('moonshotResearchRuns'), [
    'COMPLETED',
    'FAILED',
    'PARTIAL',
    'PENDING',
    'RUNNING',
  ])
  assert.deepEqual(await statuses('moonshotProposals'), [
    'APPROVED',
    'PENDING_APPROVAL',
    'REJECTED',
  ])
})

test('demo data: uses invented projects, keeps gaps and executes nothing', async () => {
  const { store, ids } = await seed()
  for (const project of await store.list('moonshotProjects')) {
    assert.match(new URL(project.website).hostname, /\.example$/)
  }
  const stackmesh = await store.get('moonshotProjects', ids.stackmesh)
  assert.equal(stackmesh.investmentScore, undefined)
  const paylet = await store.get('moonshotProjects', ids.paylet)
  assert.ok(paylet.investmentScore > 0)
  assert.equal(paylet.tradingScore, undefined)
  const gridlane = await store.get('moonshotProjects', ids.gridlane)
  assert.ok(gridlane.scoreChange.risk > 0)
  for (const proposal of await store.list('moonshotProposals')) {
    assert.equal(proposal.executionStatus, 'DISABLED')
  }
})

test('demo data: the history has a clear order and lies in the past', async () => {
  const { store } = await seed()
  const times = (await store.list('moonshotActivity')).map((entry) => entry.at)
  assert.equal(new Set(times).size, times.length)
  assert.ok(times.every((at) => at < '2026-12-25T12:00:00.000Z'))
})
