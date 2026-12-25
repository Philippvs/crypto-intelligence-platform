/**
 * Writes docs/moonshot-lab/mcp-tools.md and the type reference in data-model.md.
 * Schemas come from the real MCP server and examples from real calls against a memory store, so the
 * reference cannot drift from the code. `--check` fails when the files are outdated.
 * Usage: pnpm docs:moonshot
 */
import { readFile, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'

import prettier from 'prettier'

import * as kit from '../functions/moonshot.testkit.js'

const requireFromFunctions = createRequire(new URL('../functions/package.json', import.meta.url))
const { approveProjectForResearch } = requireFromFunctions('./lib/domain/moonshot/decisions.js')

const file = (path) => new URL(`../${path}`, import.meta.url)
const READ = 'Read-only.'
const SAME = 'The same content returns the stored record with `created: false`.'

/** What the schema cannot say: result fields, what a repeated call does, what is written. */
const NOTES = {
  start_moonshot_discovery_run: {
    output:
      'persisted, runId, created, run: DiscoveryRun, nextSteps: string[], requiredSources?: {id, name, area}[], suggestedNarratives?: string[]',
    repeat:
      'Same `idempotencyKey`, or a run that is still active: the existing run comes back with `created: false`. A key whose run is FAILED starts a new run.',
    stores: 'moonshotDiscoveryRuns, moonshotActivity',
  },
  get_moonshot_discovery_run: { output: 'run: DiscoveryRun', repeat: READ },
  complete_moonshot_discovery_run: {
    output: 'persisted, run: DiscoveryRun, alreadyFinished',
    repeat: 'Returns the stored run with `alreadyFinished: true`; the new report is ignored.',
    stores: 'moonshotDiscoveryRuns, moonshotActivity',
  },
  fail_moonshot_discovery_run: {
    output: 'persisted, run: DiscoveryRun',
    repeat: 'Returns the failed run unchanged.',
    stores: 'moonshotDiscoveryRuns, moonshotActivity',
  },
  get_moonshot_discovery_history: { output: 'runs: DiscoveryRun[], totalRuns', repeat: READ },
  list_moonshot_projects: { repeat: READ },
  get_moonshot_project: { repeat: READ },
  upsert_moonshot_project: {
    repeat: '`outcome: "UNCHANGED"`. Links identify the project, so no second one is created.',
    stores:
      'moonshotProjects, moonshotProjectKeys, moonshotRevisions (on change), the run, moonshotActivity',
  },
  upsert_moonshot_token: {
    repeat: 'The same chain and address always hit the same token; without changes: `UNCHANGED`.',
    stores: 'moonshotTokens, moonshotRevisions (on change), the project, the run',
  },
  save_moonshot_source: { repeat: SAME, stores: 'moonshotSources, the run' },
  save_moonshot_observation: { repeat: SAME, stores: 'moonshotObservations, the run' },
  save_moonshot_score: {
    repeat: SAME,
    stores: 'moonshotScores, totals and status on moonshotProjects, the run',
  },
  start_moonshot_research: {
    repeat: 'While the research is running: the same run with `started: false`.',
    stores: 'moonshotResearchRuns, moonshotActivity',
  },
  get_moonshot_research: { repeat: READ },
  save_moonshot_research_finding: {
    repeat: SAME,
    stores: 'moonshotFindings, moonshotResearchRuns',
  },
  save_moonshot_research_report: {
    repeat: `${SAME} Other content creates the next version.`,
    stores: 'moonshotResearchReports, moonshotResearchRuns',
  },
  complete_moonshot_research: {
    repeat: 'Returns the stored run with `alreadyFinished: true`.',
    stores: 'moonshotResearchRuns, moonshotProjects, moonshotActivity',
  },
  fail_moonshot_research: {
    repeat: 'Returns the failed run; no further attempt is queued (`retryRunId: null`).',
    stores: 'moonshotResearchRuns, moonshotProjects, moonshotActivity',
  },
  get_project_research_history: { repeat: READ },
  reject_moonshot_project: {
    repeat: 'Returns the rejected project.',
    stores: 'moonshotProjects, moonshotDecisions, moonshotActivity',
  },
  add_moonshot_project_to_watchlist: {
    repeat: 'Changes nothing.',
    stores: 'moonshotProjects, moonshotDecisions, moonshotActivity',
  },
  remove_moonshot_project_from_watchlist: {
    repeat: 'Changes nothing.',
    stores: 'moonshotProjects, moonshotDecisions, moonshotActivity',
  },
  list_pending_research_approvals: { repeat: READ },
  create_investment_proposal: {
    repeat: `${SAME} This also holds for a decided or expired proposal: to propose again, change the content.`,
    stores: 'moonshotProposals, moonshotProjects, moonshotActivity',
  },
  get_investment_proposal: { repeat: READ },
  list_investment_proposals: { repeat: READ },
  list_moonshot_agents: { repeat: READ },
  get_moonshot_agent_run: { repeat: READ },
  start_moonshot_agent_run: {
    repeat: 'An active run of the same role, project and parent comes back with `created: false`.',
    stores: 'moonshotAgentRuns, moonshotActivity',
  },
  complete_moonshot_agent_run: {
    repeat: 'Returns the stored run.',
    stores: 'moonshotAgentRuns, moonshotActivity',
  },
  fail_moonshot_agent_run: {
    repeat: 'Returns the stored run.',
    stores: 'moonshotAgentRuns, moonshotActivity',
  },
  get_moonshot_agent_run_history: { repeat: READ },
}

/** Calls every tool once and keeps input and output of the first successful call. */
async function collectExamples() {
  const { ctx } = kit.createTestContext()
  const mcp = await kit.connectMcp(ctx)
  const examples = new Map()
  const call = async (name, args = {}) => {
    const output = await mcp.call(name, args)
    if (!examples.has(name)) examples.set(name, { input: args, output })
    return output
  }
  const recorder = { call }
  const approve = (projectId) =>
    approveProjectForResearch(ctx, kit.silentDispatcher, kit.ADMIN, { projectId })

  await call('start_moonshot_discovery_run', { idempotencyKey: 'daily-2026-12-25' })
  const found = await kit.discoverProject(recorder)
  const weak = await call('upsert_moonshot_project', {
    ...kit.projectInput(found.runId),
    name: 'Copy Coin',
    website: 'https://copy-coin.example',
    githubUrl: undefined,
  })
  await call('reject_moonshot_project', {
    runId: found.runId,
    projectId: weak.projectId,
    reason: 'The website copies another project and names no team.',
  })
  await call('add_moonshot_project_to_watchlist', {
    projectId: found.projectId,
    reason: 'Mainnet launch is announced for next month.',
  })
  await call('remove_moonshot_project_from_watchlist', {
    projectId: found.projectId,
    reason: 'The launch was cancelled.',
  })
  await call(
    'complete_moonshot_discovery_run',
    kit.discoveryEnd(found.runId, {}, { topInvestmentCandidates: [found.projectId] }),
  )
  const second = await call('start_moonshot_discovery_run', {})
  await call('fail_moonshot_discovery_run', {
    runId: second.runId,
    error: 'No source could be reached.',
  })
  await call('get_moonshot_discovery_run', { runId: found.runId })
  await call('get_moonshot_discovery_history', { limit: 7 })
  await call('list_moonshot_projects', { search: 'https://acme-proofs.example' })

  await approve(found.projectId)
  await call('list_pending_research_approvals')
  const research = await kit.researchProject(recorder, found.projectId)
  const agent = await call('start_moonshot_agent_run', {
    agentId: 'onchain',
    task: 'Check holders and contract rights',
    parentRunId: research.runId,
  })
  await call('get_moonshot_agent_run', { runId: agent.runId })
  await call('complete_moonshot_agent_run', {
    runId: agent.runId,
    result: 'The ten largest holders own 31% of the supply.',
  })
  const failing = await call('start_moonshot_agent_run', {
    agentId: 'monitoring',
    task: 'Check watched projects',
  })
  await call('fail_moonshot_agent_run', {
    runId: failing.runId,
    error: 'The block explorer did not answer.',
  })
  const { proposal } = await call(
    'create_investment_proposal',
    kit.proposalInput(research.runId, found.tokenId),
  )
  await call('complete_moonshot_research', kit.researchEnd(research.runId))
  await call('get_moonshot_research', { runId: research.runId })
  await call('get_project_research_history', { projectId: found.projectId })
  await call('get_moonshot_project', { projectId: found.projectId })
  await call('get_investment_proposal', { proposalId: proposal.id })
  await call('list_investment_proposals', { onlyPending: true })
  await call('list_moonshot_agents')
  await call('get_moonshot_agent_run_history', { agentId: 'onchain', limit: 5 })

  const third = await kit
    .discoverProject(recorder, {
      name: 'Other Proofs',
      website: 'https://other-proofs.example',
      githubUrl: undefined,
    })
    .catch(() => null)
  const target = third?.projectId ?? weak.projectId
  await approve(target)
  const { runId } = await call('start_moonshot_research', { projectId: target })
  await call('fail_moonshot_research', {
    runId,
    error: 'The block explorer did not answer.',
    retryable: true,
  })

  const { tools } = await mcp.client.listTools()
  await mcp.close()
  return { examples, tools: tools.filter((tool) => tool.name in NOTES) }
}

/** Keeps examples readable: first item of long lists, first three ratings of a score. */
function shorten(value, key = '') {
  if (Array.isArray(value)) return value.slice(0, 1).map((item) => shorten(item))
  if (value === null || typeof value !== 'object') return value
  const entries = Object.entries(value).filter(([, nested]) => nested !== undefined)
  const kept = ['investment', 'trading', 'risk'].includes(key) ? entries.slice(0, 1) : entries
  return Object.fromEntries(kept.map(([name, nested]) => [name, shorten(nested, name)]))
}

function typeOf(schema) {
  if (schema.enum) return schema.enum.map((value) => `"${value}"`).join(' \\| ')
  if (schema.anyOf) return schema.anyOf.map(typeOf).join(' \\| ')
  if (schema.type === 'array') return `(${typeOf(schema.items)})[]`
  return schema.type ?? 'any'
}

function limitsOf(schema) {
  const parts = []
  if (schema.minLength !== undefined && schema.minLength > 1)
    parts.push(`min ${schema.minLength} characters`)
  if (schema.maxLength !== undefined) parts.push(`max ${schema.maxLength} characters`)
  if (schema.minimum !== undefined && schema.minimum > Number.MIN_SAFE_INTEGER)
    parts.push(`≥ ${schema.minimum}`)
  if (schema.exclusiveMinimum !== undefined) parts.push(`> ${schema.exclusiveMinimum}`)
  if (schema.maximum !== undefined && schema.maximum < Number.MAX_SAFE_INTEGER)
    parts.push(`≤ ${schema.maximum}`)
  if (schema.minItems !== undefined) parts.push(`min ${schema.minItems} items`)
  if (schema.maxItems !== undefined) parts.push(`max ${schema.maxItems} items`)
  if (schema.default !== undefined) parts.push(`default ${JSON.stringify(schema.default)}`)
  if (schema.items?.maxLength !== undefined && schema.items.type === 'string')
    parts.push(`each max ${schema.items.maxLength} characters`)
  return parts.join(', ')
}

function inputRows(schema, prefix = '') {
  return Object.entries(schema.properties ?? {}).flatMap(([name, field]) => {
    const path = `${prefix}${name}`
    const required = (schema.required ?? []).includes(name) && field.default === undefined
    const isRating = field.properties?.score !== undefined
    const about = [field.description?.replace(/\.$/, ''), limitsOf(field)]
      .filter(Boolean)
      .join('. ')
    const type = isRating ? 'Rating' : typeOf(field)
    const row = `| \`${path}\` | ${type} | ${required ? 'yes' : 'no'} | ${about} |`
    if (isRating) return [row]
    const nested = field.type === 'array' ? field.items : field
    return [
      row,
      ...(nested?.properties
        ? inputRows(nested, `${path}${field.type === 'array' ? '[]' : ''}.`)
        : []),
    ]
  })
}

function shapeOf(value) {
  if (value === null) return 'null'
  if (Array.isArray(value)) return `${value.length === 0 ? 'unknown' : shapeOf(value[0])}[]`
  return typeof value === 'object' ? 'object' : typeof value
}

const json = (value) => `\`\`\`json\n${JSON.stringify(value, null, 2)}\n\`\`\``

function renderTool(tool, example) {
  const note = NOTES[tool.name]
  const [about, errors] = tool.description.split(/ Errors?: /)
  const rows = inputRows(tool.inputSchema)
  const output =
    note.output ??
    Object.entries(example.output)
      .map(([name, value]) => `${name}: ${shapeOf(value)}`)
      .join(', ')
  return `## \`${tool.name}\`

${about}

**Input**

${rows.length === 0 ? 'No fields: send `{}`.' : `| Field | Type | Required | Meaning |\n| --- | --- | --- | --- |\n${rows.join('\n')}`}

**Output:** \`{ ${output} }\`

**Example call**

${json(shorten(example.input))}

**Example result** (shortened)

${json(shorten(example.output))}

**Errors:** ${errors ?? 'Only the general errors above.'}

**Repeated call:** ${note.repeat}

**Stores:** ${note.stores ?? 'Nothing.'}
`
}

async function render() {
  const { examples, tools } = await collectExamples()
  const missing = Object.keys(NOTES).filter((name) => !examples.has(name))
  if (missing.length > 0) throw new Error(`No example for: ${missing.join(', ')}`)
  const intro = await readFile(file('scripts/moonshot-tools-intro.md'), 'utf8')
  const list = tools.map((tool) => `- [\`${tool.name}\`](#${tool.name}): ${tool.title}`).join('\n')
  const reference = [
    intro.replace('{{TOOLS}}', list),
    ...tools.map((tool) => renderTool(tool, examples.get(tool.name))),
  ].join('\n')

  const model = await readFile(file('functions/src/domain/moonshot/model.ts'), 'utf8')
  const dataModel = await readFile(file('docs/moonshot-lab/data-model.md'), 'utf8')
  const marker = '<!-- generated: types -->'
  const head = dataModel.split(marker)[0]
  return {
    'docs/moonshot-lab/mcp-tools.md': reference,
    'docs/moonshot-lab/data-model.md': `${head}${marker}\n\n\`\`\`ts\n${model.trim()}\n\`\`\`\n`,
  }
}

const options = await prettier.resolveConfig(file('package.json'))
let outdated = false
for (const [path, content] of Object.entries(await render())) {
  const formatted = await prettier.format(content, { ...options, parser: 'markdown' })
  if (process.argv.includes('--check')) {
    if ((await readFile(file(path), 'utf8')) !== formatted) {
      console.error(`${path} is outdated. Run pnpm docs:moonshot.`)
      outdated = true
    }
  } else {
    await writeFile(file(path), formatted)
    console.log(`Wrote ${path}`)
  }
}
if (outdated) process.exit(1)
