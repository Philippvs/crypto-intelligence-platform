/**
 * Plays the part of Grok in e2e tests: calls the real MCP tools against the Firestore emulator.
 * Usage: node scripts/moonshot-e2e-grok.mjs reset | reset-and-discover
 *   | research <projectId> | propose-again <projectId>
 */
import { openMoonshotEmulator } from './lib/moonshot-emulator.mjs'

const { ctx, reset } = openMoonshotEmulator()
const kit = await import('../functions/moonshot.testkit.js')

const [command, projectId] = process.argv.slice(2)
const mcp = await kit.connectMcp(ctx)

if (command === 'reset') {
  await reset()
  console.log('{}')
} else if (command === 'reset-and-discover') {
  await reset()
  const found = await kit.discoverProject(mcp)
  const weak = await mcp.call(
    'upsert_moonshot_project',
    kit.projectInput(found.runId, {
      name: 'Hype Only',
      website: 'https://hype-only.example',
      githubUrl: undefined,
      chains: [],
      projectPhase: 'PRE_TOKEN',
    }),
  )
  await mcp.call(
    'complete_moonshot_discovery_run',
    kit.discoveryEnd(
      found.runId,
      { sourcesFailed: ['dune'] },
      { topInvestmentCandidates: [found.projectId] },
    ),
  )
  console.log(JSON.stringify({ projectId: found.projectId, weakProjectId: weak.projectId }))
} else if (command === 'research') {
  const { tokens } = await mcp.call('get_moonshot_project', { projectId })
  const { runId } = await kit.researchProject(mcp, projectId)
  await mcp.call('create_investment_proposal', kit.proposalInput(runId, tokens[0].id))
  await mcp.call('complete_moonshot_research', kit.researchEnd(runId))
  console.log(JSON.stringify({ runId }))
} else if (command === 'propose-again') {
  const { tokens, project } = await mcp.call('get_moonshot_project', { projectId })
  const { proposal } = await mcp.call(
    'create_investment_proposal',
    kit.proposalInput(project.latestResearchRunId, tokens[0].id, { budgetUsd: 5000 }),
  )
  console.log(JSON.stringify({ proposalId: proposal.id }))
} else {
  throw new Error(`Unknown command: ${command}`)
}
await mcp.close()
