import assert from 'node:assert/strict'
import test from 'node:test'

import {
  approveProjectForResearch,
  decideProposal,
  rejectProjectAsUser,
  requestFurtherResearch,
  setWatchlistAsUser,
} from './lib/domain/moonshot/decisions.js'
import { MOONSHOT_TOOLS } from './lib/mcp/constants.js'
import {
  addUntradableProject,
  ADMIN,
  connectMcp,
  createTestContext,
  discoverProject,
  discoveryEnd,
  EVM_ADDRESS,
  fullRatings,
  projectInput,
  proposalInput,
  rate,
  researchEnd,
  researchProject,
  silentDispatcher,
  sourceInput,
  VISITOR,
} from './moonshot.testkit.js'

const HOUR = 60 * 60 * 1000
const code = (expected) => (error) => error.code === expected

async function setup(t) {
  const environment = createTestContext()
  const mcp = await connectMcp(environment.ctx)
  t.after(() => mcp.close())
  const { ctx } = environment
  return {
    ...environment,
    mcp,
    store: ctx.store,
    approve: (projectId, userId = ADMIN) =>
      approveProjectForResearch(ctx, silentDispatcher, userId, { projectId }),
    project: (id) => ctx.store.get('moonshotProjects', id),
  }
}

async function setupProposal(t) {
  const env = await setup(t)
  const { mcp } = env
  const found = await discoverProject(mcp)
  await mcp.call('complete_moonshot_discovery_run', discoveryEnd(found.runId))
  await env.approve(found.projectId)
  const research = await researchProject(mcp, found.projectId)
  const { proposal } = await mcp.call(
    'create_investment_proposal',
    proposalInput(research.runId, found.tokenId),
  )
  await mcp.call('complete_moonshot_research', researchEnd(research.runId))
  const decide = (decision, overrides = {}, userId = ADMIN) =>
    decideProposal(env.ctx, userId, {
      proposalId: proposal.id,
      version: proposal.version,
      parametersHash: proposal.parametersHash,
      decision,
      ...overrides,
    })
  return { ...env, ...found, researchRunId: research.runId, proposal, decide }
}

test('tools: all are listed with a usable description and a strict schema', async (t) => {
  const { mcp } = await setup(t)
  const { tools } = await mcp.client.listTools()
  const byName = new Map(tools.map((tool) => [tool.name, tool]))
  for (const name of Object.values(MOONSHOT_TOOLS)) {
    const tool = byName.get(name)
    assert.ok(tool, `${name} is missing`)
    assert.ok(tool.description.length > 80, `${name} needs a description`)
    assert.equal(tool.inputSchema.additionalProperties, false, `${name} must be strict`)
  }
  assert.deepEqual(byName.get('save_moonshot_source').inputSchema.properties.evidenceStatus.enum, [
    'VERIFIED',
    'PROJECT_REPORTED',
    'UNVERIFIED',
    'CONTRADICTED',
  ])
})

test('tools: Grok has no tool to approve anything', async (t) => {
  const { mcp } = await setup(t)
  const { tools } = await mcp.client.listTools()
  assert.deepEqual(
    tools
      .map((tool) => tool.name)
      .filter((name) => /^(approve|decide|execute|reject_inv)/.test(name)),
    [],
  )
})

test('discovery: a full run stores every part, not only the report', async (t) => {
  const { mcp, store, project } = await setup(t)
  const { runId, projectId, tokenId } = await discoverProject(mcp)
  const { run } = await mcp.call(
    'complete_moonshot_discovery_run',
    discoveryEnd(runId, {}, { topInvestmentCandidates: [projectId] }),
  )
  assert.equal(run.status, 'COMPLETED')
  assert.equal(run.projectsDiscovered, 1)
  assert.equal(run.projectsUpdated, 0)
  assert.deepEqual([run.sourceCount, run.observationCount, run.scoreCount], [1, 1, 1])

  const stored = await project(projectId)
  assert.equal(stored.status, 'PENDING_REVIEW')
  assert.equal(stored.investmentScore, 70)
  assert.equal(stored.riskScore, 30)
  // Team and adoption are not counted: a liquidity figure proves neither.
  assert.equal(stored.evidenceConfidence, 91)
  assert.deepEqual(stored.narratives, ['verifiable-ai'])
  assert.equal((await store.get('moonshotTokens', tokenId)).contractAddress, EVM_ADDRESS)
  assert.ok((await store.list('moonshotActivity')).length >= 4)
})

test('discovery: only one run is active and a daily key runs once', async (t) => {
  const { mcp, store } = await setup(t)
  const key = { idempotencyKey: 'daily-2026-12-25' }
  const [first, second] = await Promise.all([
    mcp.call('start_moonshot_discovery_run', key),
    mcp.call('start_moonshot_discovery_run', key),
  ])
  assert.equal(first.runId, second.runId)
  assert.equal(first.created, true)
  assert.equal(second.created, false)

  await mcp.call(
    'complete_moonshot_discovery_run',
    discoveryEnd(first.runId, { noSignificantChange: true }),
  )
  const again = await mcp.call('start_moonshot_discovery_run', key)
  assert.equal(again.created, false)
  assert.equal(again.run.status, 'COMPLETED')
  assert.match(again.run.summary, /^NO SIGNIFICANT CHANGE/)
  assert.equal((await store.list('moonshotDiscoveryRuns')).length, 1)
})

test('discovery: a failed day can be started again', async (t) => {
  const { mcp } = await setup(t)
  const key = { idempotencyKey: 'daily-2026-12-25' }
  const first = await mcp.call('start_moonshot_discovery_run', key)
  await mcp.call('fail_moonshot_discovery_run', {
    runId: first.runId,
    error: 'No source reachable',
  })
  const second = await mcp.call('start_moonshot_discovery_run', key)
  assert.equal(second.created, true)
  assert.notEqual(second.runId, first.runId)
})

test('discovery: an abandoned run ends as FAILED and does not block the next day', async (t) => {
  const { mcp, store, advance } = await setup(t)
  const first = await mcp.call('start_moonshot_discovery_run', {})
  advance(4 * HOUR)
  const second = await mcp.call('start_moonshot_discovery_run', {})
  assert.equal(second.created, true)
  const abandoned = await store.get('moonshotDiscoveryRuns', first.runId)
  assert.equal(abandoned.status, 'FAILED')
  assert.match(abandoned.errors[0], /No activity/)
})

test('discovery: failed sources make a run PARTIAL, unavailable ones do not', async (t) => {
  const { mcp } = await setup(t)
  const { runId } = await mcp.call('start_moonshot_discovery_run', {})
  const { run } = await mcp.call(
    'complete_moonshot_discovery_run',
    discoveryEnd(runId, { sourcesFailed: ['dune'] }),
  )
  assert.equal(run.status, 'PARTIAL')
  assert.deepEqual(run.sourcesUnavailable, ['discord'])
  const late = await mcp.callError('upsert_moonshot_project', projectInput(runId))
  assert.match(late, /\[INVALID_STATE\].*Nothing was saved/)
})

test('discovery: the report cannot contradict the stored data', async (t) => {
  const { mcp } = await setup(t)
  const { runId } = await mcp.call('start_moonshot_discovery_run', {})
  const { projectId } = await mcp.call('upsert_moonshot_project', projectInput(runId))
  const complete = (overrides, report) =>
    mcp.callError('complete_moonshot_discovery_run', discoveryEnd(runId, overrides, report))
  assert.match(
    await complete({}, { topInvestmentCandidates: [projectId] }),
    /need a published score/,
  )
  assert.match(await complete({}, { watchlistCandidates: ['prj_invented'] }), /unknown projects/)
  assert.match(await complete({ noSignificantChange: true }), /not possible/)
})

test('discovery: a run adds at most three new projects', async (t) => {
  const { mcp, store } = await setup(t)
  const { runId, maxNewProjects } = await mcp.call('start_moonshot_discovery_run', {})
  assert.equal(maxNewProjects, 3)
  const add = (number) =>
    projectInput(runId, {
      name: `Project ${number}`,
      website: `https://project-${number}.example`,
      githubUrl: undefined,
    })
  for (const number of [1, 2, 3]) await mcp.call('upsert_moonshot_project', add(number))
  assert.match(await mcp.callError('upsert_moonshot_project', add(4)), /limit per run/)
  const update = { ...add(1), changeSummary: 'Mainnet is live.' }
  assert.equal((await mcp.call('upsert_moonshot_project', update)).outcome, 'UPDATED')
  assert.equal((await store.list('moonshotProjects')).length, 3)
})

test('discovery: investment candidates need a tradable token, at most three are named', async (t) => {
  const { mcp } = await setup(t)
  const { runId } = await mcp.call('start_moonshot_discovery_run', {})
  const projectId = await addUntradableProject(
    mcp,
    projectInput(runId, { projectPhase: 'PRE_TOKEN' }),
  )
  const { source } = await mcp.call('save_moonshot_source', sourceInput(runId, projectId))
  const { observation } = await mcp.call('save_moonshot_observation', {
    runId,
    projectId,
    kind: 'PRODUCT',
    statement: 'The product is live.',
    classification: 'FACT',
    sentiment: 'POSITIVE',
    sourceIds: [source.id],
    observedAt: '2026-12-25T07:30:00Z',
  })
  await mcp.call('save_moonshot_score', { runId, projectId, ...fullRatings(observation.id) })
  const end = discoveryEnd(runId, {}, { topInvestmentCandidates: [projectId] })
  assert.match(await mcp.callError('complete_moonshot_discovery_run', end), /need a stored token/)
  const four = discoveryEnd(runId, {}, { topInvestmentCandidates: Array(4).fill(projectId) })
  await mcp.callError('complete_moonshot_discovery_run', four)

  const token = { runId, projectId, chain: 'base', launchStatus: 'PRE_LAUNCH' }
  await mcp.call('upsert_moonshot_token', token)
  assert.match(await mcp.callError('complete_moonshot_discovery_run', end), /need a stored token/)
  await mcp.call('upsert_moonshot_token', {
    ...token,
    contractAddress: EVM_ADDRESS,
    launchStatus: 'TRADABLE',
  })
  const { run } = await mcp.call('complete_moonshot_discovery_run', end)
  assert.equal(run.status, 'COMPLETED')
  assert.deepEqual(run.report.screenedOut, [])
})

test('discovery: top candidates need a minimum score and a limited risk', async (t) => {
  const { mcp } = await setup(t)
  const { runId, projectId, observationId } = await discoverProject(mcp)
  const rateAs = (investment, trading, risk) => {
    const only = (family, value) =>
      Object.fromEntries(
        Object.entries(fullRatings(observationId)[family]).map(([name, rating]) => [
          name,
          { ...rating, score: value },
        ]),
      )
    return mcp.call('save_moonshot_score', {
      runId,
      projectId,
      investment: only('investment', investment),
      trading: only('trading', trading),
      risk: only('risk', risk),
    })
  }
  const invest = discoveryEnd(runId, {}, { topInvestmentCandidates: [projectId] })
  const trade = discoveryEnd(runId, {}, { topTradingCandidates: [projectId] })
  const refused = (input) => mcp.callError('complete_moonshot_discovery_run', input)

  await rateAs(64, 64, 60)
  assert.match(await refused(invest), /investment score of at least 65.*has 64/)
  assert.match(await refused(trade), /trading score of at least 65.*has 64/)
  await rateAs(90, 90, 61)
  assert.match(await refused(invest), /risk of at most 60.*has 61/)
  assert.match(await refused(trade), /risk of at most 60.*has 61/)

  await rateAs(65, 65, 60)
  const both = { topInvestmentCandidates: [projectId], topTradingCandidates: [projectId] }
  const { run } = await mcp.call('complete_moonshot_discovery_run', discoveryEnd(runId, {}, both))
  assert.equal(run.status, 'COMPLETED')
})

test('discovery: every candidate list takes only projects with a tradable token', async (t) => {
  const { mcp } = await setup(t)
  const { runId, projectId: tradable } = await discoverProject(mcp)
  const untradable = await addUntradableProject(
    mcp,
    projectInput(runId, {
      name: 'Not Yet',
      website: 'https://not-yet.example',
      githubUrl: undefined,
      projectPhase: 'TESTNET',
    }),
  )
  const end = (ids) => discoveryEnd(runId, {}, { watchlistCandidates: ids })
  const message = await mcp.callError(
    'complete_moonshot_discovery_run',
    end([tradable, untradable]),
  )
  assert.match(message, /need a stored token that is TRADABLE/)
  assert.ok(message.includes(untradable) && !message.includes(tradable))
  await mcp.call('complete_moonshot_discovery_run', end([tradable]))
})

test('discovery: new projects need a token that trades, known ones may be updated', async (t) => {
  const { mcp, store } = await setup(t)
  const { runId } = await mcp.call('start_moonshot_discovery_run', {})
  for (const projectPhase of ['PRE_LAUNCH', 'TESTNET', 'PRE_TOKEN']) {
    assert.match(
      await mcp.callError('upsert_moonshot_project', projectInput(runId, { projectPhase })),
      /trades today.*screenedOut/,
    )
  }
  assert.equal((await store.list('moonshotProjects')).length, 0)

  const projectId = await addUntradableProject(
    mcp,
    projectInput(runId, { projectPhase: 'TESTNET' }),
  )
  assert.equal((await store.get('moonshotProjects', projectId)).projectPhase, 'TESTNET')
  const { source } = await mcp.call('save_moonshot_source', sourceInput(runId, projectId))
  const { observation } = await mcp.call('save_moonshot_observation', {
    runId,
    projectId,
    kind: 'PRODUCT',
    statement: 'The testnet is live.',
    classification: 'FACT',
    sentiment: 'POSITIVE',
    sourceIds: [source.id],
    observedAt: '2026-12-25T07:30:00Z',
  })
  await mcp.call('save_moonshot_score', { runId, projectId, ...fullRatings(observation.id) })
  await mcp.call('complete_moonshot_discovery_run', discoveryEnd(runId))
  const next = await mcp.call('start_moonshot_discovery_run', {})
  assert.deepEqual(next.focusProjects, [], 'Grok does not deepen what cannot be bought')
})

test('discovery: the next run starts with known projects and their gaps', async (t) => {
  const { mcp } = await setup(t)
  const first = await discoverProject(mcp)
  await mcp.call(
    'complete_moonshot_discovery_run',
    discoveryEnd(
      first.runId,
      {},
      { screenedOut: [{ name: 'Hype Coin', reason: 'No code and no named team.' }] },
    ),
  )
  const { runId, focusProjects } = await mcp.call('start_moonshot_discovery_run', {})
  assert.equal(focusProjects.length, 1)
  assert.equal(focusProjects[0].projectId, first.projectId)
  assert.equal(focusProjects[0].tradable, true)
  assert.deepEqual(focusProjects[0].missingRatings, ['investment.team', 'investment.adoption'])
  const { runs } = await mcp.call('get_moonshot_discovery_history', {})
  const earlier = runs.find((run) => run.id === first.runId)
  assert.equal(earlier.report.screenedOut[0].name, 'Hype Coin')

  await mcp.call('reject_moonshot_project', {
    runId,
    projectId: first.projectId,
    reason: 'Copied code.',
  })
  await mcp.call('fail_moonshot_discovery_run', { runId, error: 'Test' })
  const next = await mcp.call('start_moonshot_discovery_run', {})
  assert.deepEqual(next.focusProjects, [])
})

test('sources: press releases are no proof and no time lies in the future', async (t) => {
  const { mcp } = await setup(t)
  const { runId, projectId } = await discoverProject(mcp)
  const release = sourceInput(runId, projectId, {
    type: 'NEWS',
    url: 'https://www.prnewswire.com/news-releases/acme-raises-5m.html',
  })
  assert.match(await mcp.callError('save_moonshot_source', release), /press release/)
  const saved = await mcp.call('save_moonshot_source', {
    ...release,
    evidenceStatus: 'PROJECT_REPORTED',
    retrievedAt: new Date(Date.parse('2026-12-25T08:00:00Z') + 3 * 60_000).toISOString(),
  })
  assert.ok(saved.source.retrievedAt <= saved.source.createdAt)
})

test('scores: totals of an older score version are not compared', async (t) => {
  const { mcp, store, project } = await setup(t)
  const { runId, projectId, observationId } = await discoverProject(mcp)
  const { latestScoreId } = await project(projectId)
  const old = { ...(await store.get('moonshotScores', latestScoreId)), scoreVersion: 'v1' }
  await store.runTransaction(async (tx) => tx.set('moonshotScores', old))
  await mcp.call('save_moonshot_score', { runId, projectId, ...fullRatings(observationId, 50) })
  assert.equal((await project(projectId)).scoreChange, undefined)
})

test('projects: repeated and differently spelled links find the same project', async (t) => {
  const { mcp, store } = await setup(t)
  const { runId } = await mcp.call('start_moonshot_discovery_run', {})
  const first = await mcp.call('upsert_moonshot_project', projectInput(runId))
  const same = await mcp.call('upsert_moonshot_project', projectInput(runId))
  assert.equal(same.projectId, first.projectId)
  assert.equal(same.outcome, 'UNCHANGED')
  const byGithub = await mcp.call(
    'upsert_moonshot_project',
    projectInput(runId, {
      website: undefined,
      githubUrl: 'https://GitHub.com/Acme-Proofs/Prover',
      projectPhase: 'ESTABLISHED',
    }),
  )
  assert.equal(byGithub.projectId, first.projectId)
  assert.equal(byGithub.outcome, 'UPDATED')
  assert.equal(byGithub.project.website, first.project.website, 'omitted links are kept')

  const [revision] = await store.list('moonshotRevisions', { entityId: first.projectId })
  assert.equal(revision.snapshot.projectPhase, 'EARLY_TRADABLE', 'the old version is kept')
  const found = await mcp.call('list_moonshot_projects', { search: 'https://acme-proofs.example' })
  assert.equal(found.projects[0].id, first.projectId)
})

test('projects: links of two projects are a conflict, equal names only a warning', async (t) => {
  const { mcp } = await setup(t)
  const { runId } = await mcp.call('start_moonshot_discovery_run', {})
  await mcp.call('upsert_moonshot_project', projectInput(runId))
  const other = { website: 'https://other.example', githubUrl: 'https://github.com/other/app' }
  const second = await mcp.call('upsert_moonshot_project', projectInput(runId, other))
  assert.equal(second.outcome, 'CREATED')
  assert.equal(second.possibleDuplicates.length, 1)
  const mixed = projectInput(runId, { githubUrl: other.githubUrl })
  assert.match(await mcp.callError('upsert_moonshot_project', mixed), /\[CONFLICT\]/)
})

test('projects: incomplete data is stored as missing; no link at all is refused', async (t) => {
  const { mcp, project } = await setup(t)
  const { runId } = await mcp.call('start_moonshot_discovery_run', {})
  const nameOnly = projectInput(runId, { website: undefined, githubUrl: undefined })
  assert.match(await mcp.callError('upsert_moonshot_project', nameOnly), /identifying link/)
  const { projectId } = await mcp.call('upsert_moonshot_project', {
    ...nameOnly,
    socialUrls: ['https://x.com/acmeproofs'],
    chains: [],
  })
  const stored = await project(projectId)
  assert.equal(stored.investmentScore, undefined)
  assert.equal(stored.status, 'DISCOVERED')
})

test('schema: unknown fields and wrong types are refused, not dropped', async (t) => {
  const { mcp, store } = await setup(t)
  const { runId } = await mcp.call('start_moonshot_discovery_run', {})
  await mcp.callError('upsert_moonshot_project', projectInput(runId, { investmentScore: 99 }))
  await mcp.callError('upsert_moonshot_project', projectInput(runId, { projectPhase: 'MOON' }))
  assert.equal((await store.list('moonshotProjects')).length, 0)
})

test('tokens: chain and address identify, symbols do not', async (t) => {
  const { mcp, store } = await setup(t)
  const { runId, projectId, tokenId } = await discoverProject(mcp)
  const token = { runId, projectId, symbol: 'ACME', launchStatus: 'TRADABLE' }
  const onEthereum = await mcp.call('upsert_moonshot_token', {
    ...token,
    chain: 'ethereum',
    contractAddress: EVM_ADDRESS,
  })
  assert.notEqual(onEthereum.tokenId, tokenId)
  const kept = await mcp.call('upsert_moonshot_token', {
    ...token,
    chain: 'base',
    contractAddress: EVM_ADDRESS,
  })
  assert.equal(kept.tokenId, tokenId)
  assert.equal(kept.outcome, 'UNCHANGED')
  assert.equal(kept.token.market.liquidityUsd, 2_000_000)

  const wrong = { ...token, chain: 'solana', contractAddress: EVM_ADDRESS }
  assert.match(await mcp.callError('upsert_moonshot_token', wrong), /not a valid contract address/)
  assert.match(
    await mcp.callError('upsert_moonshot_token', { ...token, chain: 'base' }),
    /needs its/,
  )

  const other = await mcp.call(
    'upsert_moonshot_project',
    projectInput(runId, { name: 'Copycat', website: 'https://copy.example', githubUrl: undefined }),
  )
  const stolen = {
    ...token,
    projectId: other.projectId,
    chain: 'base',
    contractAddress: EVM_ADDRESS,
  }
  assert.match(await mcp.callError('upsert_moonshot_token', stolen), /\[CONFLICT\]/)
  assert.equal((await store.list('moonshotTokens')).length, 2)
})

test('tokens: a launch replaces the entry without a contract', async (t) => {
  const { mcp, store } = await setup(t)
  const { runId } = await mcp.call('start_moonshot_discovery_run', {})
  const { projectId } = await mcp.call('upsert_moonshot_project', projectInput(runId))
  const token = { runId, projectId, chain: 'base' }
  const before = await mcp.call('upsert_moonshot_token', { ...token, launchStatus: 'NOT_LAUNCHED' })
  const after = await mcp.call('upsert_moonshot_token', {
    ...token,
    launchStatus: 'TRADABLE',
    contractAddress: EVM_ADDRESS,
  })
  const old = await store.get('moonshotTokens', before.tokenId)
  assert.equal(old.supersededByTokenId, after.tokenId)
})

test('tokens: older market figures never replace newer ones', async (t) => {
  const { mcp } = await setup(t)
  const { runId, projectId, sourceId } = await discoverProject(mcp)
  const result = await mcp.call('upsert_moonshot_token', {
    runId,
    projectId,
    chain: 'base',
    contractAddress: EVM_ADDRESS,
    launchStatus: 'TRADABLE',
    market: { asOf: '2026-12-20T00:00:00Z', sourceIds: [sourceId], liquidityUsd: 5 },
  })
  assert.equal(result.token.market.liquidityUsd, 2_000_000)
  assert.match(result.warnings.join(), /newer/)
})

test('sources: project statements are not proof and repeated calls add nothing', async (t) => {
  const { mcp, store } = await setup(t)
  const { runId, projectId, sourceId } = await discoverProject(mcp)
  const website = sourceInput(runId, projectId, {
    type: 'OFFICIAL_WEBSITE',
    url: 'https://acme-proofs.example/team',
  })
  assert.match(await mcp.callError('save_moonshot_source', website), /cannot be VERIFIED/)
  const confirmed = { ...website, confirmedBySourceId: sourceId }
  const first = await mcp.call('save_moonshot_source', confirmed)
  const second = await mcp.call('save_moonshot_source', confirmed)
  assert.equal(first.created, true)
  assert.equal(second.created, false)
  assert.equal(second.source.id, first.source.id)
  assert.equal((await store.list('moonshotSources')).length, 2)
  const selfMade = {
    ...website,
    url: 'https://acme-proofs.example/x',
    confirmedBySourceId: first.source.id,
  }
  assert.match(await mcp.callError('save_moonshot_source', selfMade), /does not publish itself/)
})

test('evidence: missing sources and unproven ratings are refused', async (t) => {
  const { mcp } = await setup(t)
  const { runId, projectId, observationId } = await discoverProject(mcp)
  const observation = {
    runId,
    projectId,
    kind: 'TEAM',
    statement: 'The team is public.',
    classification: 'FACT',
    sentiment: 'POSITIVE',
    observedAt: '2026-12-25T07:00:00Z',
  }
  const missing = { ...observation, sourceIds: ['src_missing'] }
  assert.match(await mcp.callError('save_moonshot_observation', missing), /\[NOT_FOUND\]/)
  assert.match(
    await mcp.callError('save_moonshot_observation', { ...observation, sourceIds: [] }),
    /needs at least one sourceId/,
  )
  const score = (investment) => ({ runId, projectId, investment, trading: {}, risk: {} })
  assert.match(
    await mcp.callError('save_moonshot_score', score({ team: rate(90) })),
    /no evidenceIds/,
  )
  assert.match(
    await mcp.callError('save_moonshot_score', score({ team: rate(90, 'obs_invented') })),
    /\[NOT_FOUND\]/,
  )
  const thin = await mcp.call('save_moonshot_score', score({ team: rate(90, observationId) }))
  assert.equal(thin.score.investmentScore, undefined)
  assert.match(thin.notes.join(), /No investment score was published/)
})

test('scores: every score is kept and the change is shown', async (t) => {
  const { mcp, store, project } = await setup(t)
  const { runId, projectId, observationId } = await discoverProject(mcp)
  const next = { runId, projectId, ...fullRatings(observationId, 50) }
  const second = await mcp.call('save_moonshot_score', next)
  const repeated = await mcp.call('save_moonshot_score', next)
  assert.equal(repeated.created, false)
  const scores = await store.list('moonshotScores', { projectId })
  assert.deepEqual(scores.map((score) => score.investmentScore).sort(), [50, 70])
  assert.ok(second.score.previousScoreId)
  assert.deepEqual((await project(projectId)).scoreChange, {
    investment: -20,
    trading: -20,
    risk: 20,
  })
})

test('approval: research cannot start without the user', async (t) => {
  const { mcp, approve, project } = await setup(t)
  const { projectId } = await discoverProject(mcp)
  assert.match(await mcp.callError('start_moonshot_research', { projectId }), /\[FORBIDDEN\]/)
  await assert.rejects(approve(projectId, VISITOR), code('FORBIDDEN'))
  await assert.rejects(approve(projectId, 'nobody'), code('FORBIDDEN'))
  assert.equal((await project(projectId)).status, 'PENDING_REVIEW')
})

test('approval: concurrent approvals create one research order', async (t) => {
  const { mcp, store, approve, project } = await setup(t)
  const { projectId } = await discoverProject(mcp)
  const results = await Promise.all([approve(projectId), approve(projectId)])
  assert.deepEqual(results.map((result) => result.created).sort(), [false, true])
  assert.equal((await store.list('moonshotResearchRuns')).length, 1)
  assert.equal((await store.list('moonshotDecisions')).length, 1)
  assert.equal((await project(projectId)).status, 'RESEARCH')

  const pending = await mcp.call('list_pending_research_approvals', {})
  assert.equal(pending.approvedWaitingForAgent[0].projectId, projectId)
  const first = await mcp.call('start_moonshot_research', { projectId })
  const second = await mcp.call('start_moonshot_research', { projectId })
  assert.equal(first.started, true)
  assert.equal(second.started, false)
  assert.equal(first.runId, second.runId)
})

test('approval: the result of the webhook call is stored and does not start the run', async (t) => {
  const { ctx, mcp } = await setup(t)
  const { projectId } = await discoverProject(mcp)
  const dispatcher = { notify: async () => ({ status: 'FAILED', detail: 'HTTP 500' }) }
  const { run } = await approveProjectForResearch(ctx, dispatcher, ADMIN, { projectId })
  assert.equal(run.status, 'PENDING')
  assert.equal(run.dispatch.status, 'FAILED')
})

test('research: missing categories make it PARTIAL', async (t) => {
  const { mcp, approve, project } = await setup(t)
  const { projectId } = await discoverProject(mcp)
  await approve(projectId)
  const { runId } = await researchProject(mcp, projectId, {
    categories: ['TECHNOLOGY'],
    outcome: 'UNSUITABLE',
  })
  const { run } = await mcp.call('complete_moonshot_research', researchEnd(runId))
  assert.equal(run.status, 'PARTIAL')
  assert.ok(run.uncoveredCategories.includes('TOKENOMICS'))
  const stored = await project(projectId)
  assert.equal(stored.status, 'PENDING_REVIEW', 'the user decides about the rejection')
  assert.equal(stored.activeResearchRunId, null)
  const again = await mcp.call('complete_moonshot_research', researchEnd(runId))
  assert.equal(again.alreadyFinished, true)
})

test('research: failures are retried at most three times under one approval', async (t) => {
  const { mcp, store, approve, project } = await setup(t)
  const { projectId } = await discoverProject(mcp)
  await approve(projectId)
  for (const attempt of [1, 2, 3]) {
    const { runId, run } = await mcp.call('start_moonshot_research', { projectId })
    assert.equal(run.attempt, attempt)
    const failed = await mcp.call('fail_moonshot_research', {
      runId,
      error: 'Timeout',
      retryable: true,
    })
    assert.equal(failed.retryRunId === null, attempt === 3)
  }
  assert.equal((await project(projectId)).status, 'PENDING_REVIEW')
  assert.match(await mcp.callError('start_moonshot_research', { projectId }), /\[FORBIDDEN\]/)
  assert.equal((await store.list('moonshotResearchRuns')).length, 3)
  assert.equal((await approve(projectId)).created, true)
})

test('research: an abandoned run is replaced by a new attempt', async (t) => {
  const { mcp, approve, advance } = await setup(t)
  const { projectId } = await discoverProject(mcp)
  await approve(projectId)
  const first = await mcp.call('start_moonshot_research', { projectId })
  advance(4 * HOUR)
  const second = await mcp.call('start_moonshot_research', { projectId })
  assert.equal(second.started, true)
  assert.equal(second.run.previousRunId, first.runId)
})

test('research: rejecting the project stops the running research', async (t) => {
  const { ctx, mcp, approve, project } = await setup(t)
  const { projectId, sourceId } = await discoverProject(mcp)
  await approve(projectId)
  const { runId } = await mcp.call('start_moonshot_research', { projectId })
  await rejectProjectAsUser(ctx, ADMIN, { projectId, reason: 'Anonymous team' })
  const error = await mcp.callError('save_moonshot_research_finding', {
    runId,
    category: 'TEAM',
    statement: 'Late finding',
    classification: 'FACT',
    sentiment: 'NEUTRAL',
    confidence: 1,
    sourceIds: [sourceId],
  })
  assert.match(error, /is FAILED/)
  const stored = await project(projectId)
  assert.equal(stored.status, 'REJECTED')
  assert.equal(stored.statusReason, 'Anonymous team')
})

test('rejection: Grok sorts out new candidates but never overrules the user', async (t) => {
  const { ctx, mcp, project } = await setup(t)
  const { runId, projectId } = await discoverProject(mcp)
  await setWatchlistAsUser(ctx, ADMIN, { projectId, watchlisted: true })
  const reject = { runId, projectId, reason: 'Weak' }
  assert.match(await mcp.callError('reject_moonshot_project', reject), /\[FORBIDDEN\]/)
  const remove = { projectId, reason: 'Weak' }
  assert.match(
    await mcp.callError('remove_moonshot_project_from_watchlist', remove),
    /Only the user can remove/,
  )
  const other = await mcp.call(
    'upsert_moonshot_project',
    projectInput(runId, { name: 'Scam', website: 'https://scam.example', githubUrl: undefined }),
  )
  await mcp.call('reject_moonshot_project', { ...reject, projectId: other.projectId })
  assert.equal((await project(other.projectId)).status, 'REJECTED')
  const update = projectInput(runId, {
    name: 'Scam 2',
    website: 'https://scam.example',
    githubUrl: undefined,
  })
  await mcp.call('upsert_moonshot_project', update)
  assert.equal((await project(other.projectId)).status, 'REJECTED', 'an update does not revive it')
})

test('watchlist: adding and removing keeps every decision', async (t) => {
  const { ctx, mcp, store, project } = await setup(t)
  const { projectId } = await discoverProject(mcp)
  await setWatchlistAsUser(ctx, ADMIN, { projectId, watchlisted: true })
  assert.equal((await project(projectId)).status, 'WATCHLIST')
  await setWatchlistAsUser(ctx, ADMIN, { projectId, watchlisted: false })
  assert.equal((await project(projectId)).status, 'PENDING_REVIEW')
  assert.equal((await store.list('moonshotDecisions')).length, 2)
})

test('proposal: the server adds checks and execution stays disabled', async (t) => {
  const { proposal, project, projectId } = await setupProposal(t)
  assert.equal(proposal.status, 'PENDING_APPROVAL')
  assert.equal(proposal.executionStatus, 'DISABLED')
  assert.equal(proposal.liquidityCheck.status, 'PASS')
  assert.equal(proposal.tradingReadiness.status, 'READY')
  assert.equal(proposal.contractAddress, EVM_ADDRESS)
  assert.equal(proposal.investmentScore, 75)
  assert.equal((await project(projectId)).status, 'HIGH_PRIORITY')
})

test('proposal: approval stores exactly what was approved', async (t) => {
  const { decide, proposal, store } = await setupProposal(t)
  await assert.rejects(decide('APPROVE', {}, VISITOR), code('FORBIDDEN'))
  await assert.rejects(decide('APPROVE', { parametersHash: 'x'.repeat(64) }), code('CONFLICT'))
  await assert.rejects(decide('APPROVE', { version: 2 }), code('CONFLICT'))
  const results = await Promise.all([decide('APPROVE'), decide('APPROVE')])
  assert.deepEqual(
    results.map((row) => row.status),
    ['APPROVED', 'APPROVED'],
  )
  const decisions = (await store.list('moonshotDecisions')).filter(
    (decision) => decision.kind === 'APPROVE_PROPOSAL',
  )
  assert.equal(decisions.length, 1)
  assert.equal(decisions[0].parametersHash, proposal.parametersHash)
  assert.deepEqual(decisions[0].approvedParameters, {
    tokenId: proposal.tokenId,
    chain: 'base',
    contractAddress: EVM_ADDRESS,
    budgetUsd: 1000,
    positionSizePct: 2,
    horizon: 'LONG_TERM',
  })
  await assert.rejects(decide('REJECT'), code('INVALID_STATE'))
})

test('proposal: stored content that was changed later cannot be approved', async (t) => {
  const { decide, proposal, store } = await setupProposal(t)
  await store.runTransaction(async (tx) => {
    tx.set('moonshotProposals', { ...proposal, budgetUsd: 999_999 })
  })
  await assert.rejects(decide('APPROVE'), code('CONFLICT'))
})

test('proposal: a new version withdraws the one on screen', async (t) => {
  const { mcp, decide, proposal, researchRunId, tokenId } = await setupProposal(t)
  const same = await mcp.call('create_investment_proposal', proposalInput(researchRunId, tokenId))
  assert.equal(same.created, false)
  const changed = await mcp.call(
    'create_investment_proposal',
    proposalInput(researchRunId, tokenId, { budgetUsd: 2000 }),
  )
  assert.equal(changed.proposal.version, 2)
  assert.equal(changed.supersededProposalId, proposal.id)
  assert.notEqual(changed.proposal.parametersHash, proposal.parametersHash)
  await assert.rejects(decide('APPROVE'), code('INVALID_STATE'))
})

test('proposal: an expired one cannot be approved', async (t) => {
  const { mcp, decide, proposal, store, advance } = await setupProposal(t)
  advance(8 * 24 * HOUR)
  await assert.rejects(decide('APPROVE'), /expired/)
  assert.equal((await store.get('moonshotProposals', proposal.id)).status, 'EXPIRED')
  const { proposals } = await mcp.call('list_investment_proposals', { onlyPending: true })
  assert.deepEqual(proposals, [])
})

test('proposal: further research withdraws it and passes the question on', async (t) => {
  const { ctx, mcp, decide, projectId, proposal, store } = await setupProposal(t)
  await requestFurtherResearch(ctx, silentDispatcher, ADMIN, {
    projectId,
    proposalId: proposal.id,
    question: 'Who holds the treasury keys?',
  })
  assert.equal((await store.get('moonshotProposals', proposal.id)).status, 'RESEARCH_REQUESTED')
  await assert.rejects(decide('APPROVE'), code('INVALID_STATE'))
  const { run } = await mcp.call('start_moonshot_research', { projectId })
  assert.equal(run.focus, 'Who holds the treasury keys?')
  assert.equal(run.researchType, 'UPDATE')
})

test('proposal: is impossible without a positive report', async (t) => {
  const { mcp, approve } = await setup(t)
  const { projectId, tokenId } = await discoverProject(mcp)
  await approve(projectId)
  const { runId } = await researchProject(mcp, projectId, { outcome: 'WATCH' })
  const error = await mcp.callError('create_investment_proposal', proposalInput(runId, tokenId))
  assert.match(error, /PROPOSE_INVESTMENT/)
})

test('agents: roles are tracked and execution is disabled', async (t) => {
  const { mcp, approve } = await setup(t)
  const start = (args) => mcp.callError('start_moonshot_agent_run', { task: 'Check', ...args })
  assert.match(await start({ agentId: 'execution' }), /\[FORBIDDEN\]/)
  assert.match(await start({ agentId: 'technology' }), /parentRunId/)
  assert.match(await start({ agentId: 'discovery' }), /start_moonshot_discovery_run/)

  const { projectId } = await discoverProject(mcp)
  await approve(projectId)
  const { runId: parentRunId } = await mcp.call('start_moonshot_research', { projectId })
  const task = { agentId: 'technology', task: 'Review the prover', parentRunId }
  const first = await mcp.call('start_moonshot_agent_run', task)
  const second = await mcp.call('start_moonshot_agent_run', task)
  assert.equal(second.runId, first.runId)
  assert.match(
    await mcp.callError('save_moonshot_source', sourceInput(first.runId, projectId)),
    /under its research run/,
  )
  await mcp.call('complete_moonshot_agent_run', { runId: first.runId, result: 'Solid', errors: [] })
  const { agents } = await mcp.call('list_moonshot_agents', {})
  assert.equal(agents.length, 8)
  assert.equal(agents.find((agent) => agent.id === 'technology').lastRun.status, 'COMPLETED')
  assert.equal(agents.find((agent) => agent.id === 'research').lastRun.status, 'RUNNING')
  assert.equal(agents.find((agent) => agent.id === 'execution').enabled, false)
})

test('agents: monitoring can add evidence to a project', async (t) => {
  const { mcp } = await setup(t)
  const { runId, projectId } = await discoverProject(mcp)
  await mcp.call('complete_moonshot_discovery_run', discoveryEnd(runId))
  const agent = { agentId: 'monitoring', task: 'Weekly check', projectId }
  const { runId: monitoringId } = await mcp.call('start_moonshot_agent_run', agent)
  await mcp.call('save_moonshot_source', sourceInput(monitoringId, projectId))
  const { runs } = await mcp.call('get_moonshot_agent_run_history', { agentId: 'monitoring' })
  assert.equal(runs[0].runId, monitoringId)
})

test('errors: an unexpected failure never claims success or shows internals', async (t) => {
  const { ctx } = createTestContext()
  ctx.store.runTransaction = async () => {
    throw new Error('internal database detail')
  }
  const mcp = await connectMcp(ctx)
  t.after(() => mcp.close())
  t.mock.method(console, 'error', () => {})
  const text = await mcp.callError('start_moonshot_discovery_run', {})
  assert.match(text, /Do not assume that the data was saved/)
  assert.doesNotMatch(text, /database detail/)
})
