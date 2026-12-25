import { createHash } from 'node:crypto'

import {
  approveProjectForResearch,
  decideProposal,
  requestFurtherResearch,
  setWatchlistAsUser,
} from './lib/domain/moonshot/decisions.js'
import { createGrokWebhookDispatcher } from './lib/domain/moonshot/dispatch.js'
import { addUntradableProject, CATEGORIES, connectMcp } from './moonshot.testkit.js'

/**
 * Invented projects for the local emulator, one for each state the app can show. They are written
 * through the real MCP tools and user decisions, so they obey the same rules as real data.
 */

const MINUTE = 60_000
const DAY = 24 * 60
const BASE58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'

const digest = (name) => createHash('sha256').update(`moonshot-demo:${name}`).digest('hex')
const evmAddress = (name) => `0x${digest(name).slice(0, 40)}`

function solanaAddress(name) {
  // A leading non-zero byte keeps the decoded length at exactly 32 bytes.
  let number = BigInt(`0x7f${digest(name).slice(2)}`)
  let text = ''
  while (number > 0n) {
    text = BASE58[Number(number % 58n)] + text
    number /= 58n
  }
  return text
}

export async function seedMoonshotDemo({ store, userId, createId, now = new Date() }) {
  let clock = now
  // Every step takes a moment, so that the activity history has a clear order.
  const tick = () => {
    clock = new Date(clock.getTime() + 500)
    return clock
  }
  const ctx = { store, createId, now: tick }
  const minutesAgo = (minutes) => {
    clock = new Date(now.getTime() - minutes * MINUTE)
  }
  const mcp = await connectMcp(ctx)
  const { call } = mcp
  const dispatcher = createGrokWebhookDispatcher({ url: '', key: '' })
  const approve = (projectId) => approveProjectForResearch(ctx, dispatcher, userId, { projectId })

  const startDiscovery = async () => {
    const day = clock.toISOString().slice(0, 10)
    const { runId } = await call('start_moonshot_discovery_run', {
      idempotencyKey: `daily-${day}`,
    })
    return runId
  }
  const finishDiscovery = (runId, report, fields = {}) =>
    call('complete_moonshot_discovery_run', {
      runId,
      sourcesQueried: ['x', 'github', 'defillama', 'dex-screener', 'block-explorers', 'rootdata'],
      sourcesFailed: [],
      sourcesUnavailable: ['discord', 'telegram'],
      noSignificantChange: false,
      report: {
        narratives: [],
        changedProjects: [],
        topInvestmentCandidates: [],
        topTradingCandidates: [],
        watchlistCandidates: [],
        criticalRisks: [],
        missingData: [],
        ...report,
      },
      ...fields,
    })
  const project = async (runId, fields) =>
    ['TESTNET', 'PRE_TOKEN', 'PRE_LAUNCH'].includes(fields.projectPhase)
      ? addUntradableProject(mcp, { runId, ...fields })
      : (await call('upsert_moonshot_project', { runId, ...fields })).projectId
  const source = async (runId, projectId, type, url, evidenceStatus, evidenceExcerpt) =>
    (
      await call('save_moonshot_source', {
        runId,
        projectId,
        type,
        url,
        evidenceStatus,
        evidenceExcerpt,
        retrievedAt: clock.toISOString(),
      })
    ).source.id
  /** A sourced usage figure or a statement about the people, as the server asks for. */
  const prove = async (runId, projectId, kind, statement, sourceId, metric) =>
    (
      await call('save_moonshot_observation', {
        runId,
        projectId,
        kind,
        sentiment: 'NEUTRAL',
        classification: 'FACT',
        statement,
        metric,
        sourceIds: [sourceId],
        observedAt: clock.toISOString(),
      })
    ).observation.id
  const observe = async (runId, projectId, kind, sentiment, classification, statement, ...ids) =>
    (
      await call('save_moonshot_observation', {
        runId,
        projectId,
        kind,
        sentiment,
        classification,
        statement,
        sourceIds: ids,
        observedAt: clock.toISOString(),
      })
    ).observation.id
  const token = async (runId, projectId, chain, contractAddress, symbol, sourceId, figures) =>
    (
      await call('upsert_moonshot_token', {
        runId,
        projectId,
        chain,
        contractAddress,
        symbol,
        launchStatus: 'TRADABLE',
        market: { asOf: clock.toISOString(), sourceIds: [sourceId], ...figures },
      })
    ).tokenId
  /**
   * `values` maps a dimension to its rating; dimensions that are left out have no data.
   * `evidence` is one id for all, or `{ all, team, adoption }`.
   */
  const rate = (values, evidence) =>
    Object.fromEntries(
      Object.entries(values).map(([name, score]) => [
        name,
        {
          score,
          reasoning: 'See the linked statement and its source.',
          evidenceIds: [evidence[name] ?? evidence.all ?? evidence],
        },
      ]),
    )
  const score = (runId, projectId, evidence, { investment = {}, trading = {}, risk = {} }) =>
    call('save_moonshot_score', {
      runId,
      projectId,
      investment: rate(investment, evidence),
      trading: rate(trading, evidence),
      risk: rate(risk, evidence),
    })
  const findings = async (runId, rows, defaultSource) => {
    const ids = {}
    for (const [category, sentiment, classification, statement, sourceId] of rows) {
      const { finding } = await call('save_moonshot_research_finding', {
        runId,
        category,
        sentiment,
        classification,
        statement,
        confidence: classification === 'FACT' ? 0.9 : 0.6,
        sourceIds: [sourceId ?? defaultSource],
      })
      ids.all = finding.id
      if (category === 'TEAM') ids.team = finding.id
      if (category === 'ADOPTION') ids.adoption = finding.id
    }
    return ids
  }
  const report = (runId, outcome, verdicts, fields) =>
    call('save_moonshot_research_report', {
      runId,
      outcome,
      verdicts: {
        goodProject: verdicts[0],
        goodToken: verdicts[1],
        goodEntryPrice: verdicts[2],
        goodTradingOpportunity: verdicts[3],
        sufficientLiquidity: verdicts[4],
        acceptableRisk: verdicts[5],
      },
      ...fields,
    })
  const finishResearch = (runId, fields = {}) =>
    call('complete_moonshot_research', {
      runId,
      sourcesQueried: ['github', 'block-explorers', 'dex-screener', 'project-websites'],
      sourcesFailed: [],
      missingInformation: [],
      ...fields,
    })

  /* Four days ago: the first discovery run */

  minutesAgo(4 * DAY)
  const firstRun = await startDiscovery()
  const veridion = await project(firstRun, {
    name: 'Veridion Proofs',
    description:
      'Lets apps prove that an AI model produced a given answer, without showing model or input.',
    website: 'https://veridion-proofs.example',
    githubUrl: 'https://github.com/veridion-proofs-demo',
    socialUrls: ['https://x.com/veridion_proofs_demo'],
    narratives: ['verifiable-ai', 'zk-zkvm'],
    chains: ['base'],
    projectPhase: 'EARLY_TRADABLE',
  })
  const veridionPool = await source(
    firstRun,
    veridion,
    'ON_CHAIN',
    `https://basescan.org/token/${evmAddress('veridion')}`,
    'VERIFIED',
    'Main pool: 3,150,000 USD. Holders: 8,420.',
  )
  await token(firstRun, veridion, 'base', evmAddress('veridion'), 'VRDN', veridionPool, {
    priceUsd: 0.184,
    marketCap: 24_800_000,
    fdv: 184_000_000,
    liquidityUsd: 2_900_000,
    volume24hUsd: 1_240_000,
    holderCount: 8_120,
  })
  const veridionUsage = await observe(
    firstRun,
    veridion,
    'ONCHAIN_ACTIVITY',
    'POSITIVE',
    'FACT',
    'The verifier contract checked 41,000 proofs in the last 30 days.',
    veridionPool,
  )
  const veridionProofs = await prove(
    firstRun,
    veridion,
    'ONCHAIN_ACTIVITY',
    'About 1,370 proofs were checked per day.',
    veridionPool,
    { name: 'proofs_per_day', value: 1370, unit: 'proofs' },
  )
  await score(
    firstRun,
    veridion,
    { all: veridionUsage, adoption: veridionProofs },
    {
      investment: { technology: 80, product: 72, adoption: 66, market: 70, developerActivity: 74 },
      trading: { momentum: 58, volume: 60, liquidity: 64, marketStructure: 55 },
      risk: { security: 35, liquidity: 38, holderConcentration: 44, volatility: 60 },
    },
  )

  const nullpay = await project(firstRun, {
    name: 'Nullpay',
    description: 'Private stablecoin payments for shops, with an optional view key for accounting.',
    website: 'https://nullpay.example',
    githubUrl: 'https://github.com/nullpay-demo',
    narratives: ['privacy', 'agentic-payments'],
    chains: ['ethereum'],
    projectPhase: 'EARLY_TRADABLE',
  })
  const nullpayPool = await source(
    firstRun,
    nullpay,
    'ON_CHAIN',
    `https://etherscan.io/token/${evmAddress('nullpay')}`,
    'VERIFIED',
    'Main pool: 5,600,000 USD. Contract is not upgradable.',
  )
  const nullpayToken = await token(
    firstRun,
    nullpay,
    'ethereum',
    evmAddress('nullpay'),
    'NPAY',
    nullpayPool,
    {
      priceUsd: 1.27,
      marketCap: 61_000_000,
      fdv: 127_000_000,
      liquidityUsd: 5_600_000,
      volume24hUsd: 2_300_000,
      circulatingSupply: 48_000_000,
      totalSupply: 100_000_000,
      maxSupply: 100_000_000,
      holderCount: 15_300,
    },
  )
  const nullpayFact = await observe(
    firstRun,
    nullpay,
    'PRODUCT',
    'POSITIVE',
    'FACT',
    '1,900 different shops received a payment in the last 30 days.',
    nullpayPool,
  )
  const nullpayRatings = {
    investment: {
      technology: 74,
      team: 70,
      product: 82,
      adoption: 78,
      market: 72,
      tokenomics: 68,
      valuation: 62,
    },
    trading: { momentum: 61, volume: 70, liquidity: 76, marketStructure: 63, catalysts: 58 },
    risk: { security: 28, liquidity: 26, holderConcentration: 35, tokenDilution: 40 },
  }
  const nullpayShops = await prove(
    firstRun,
    nullpay,
    'ONCHAIN_ACTIVITY',
    'About 260 shops received a payment per day.',
    nullpayPool,
    { name: 'shops_per_day', value: 260, unit: 'shops' },
  )
  await score(firstRun, nullpay, { all: nullpayFact, adoption: nullpayShops }, nullpayRatings)

  const oraclebay = await project(firstRun, {
    name: 'Oraclebay',
    description: 'Prediction markets for weather and harvests, settled by independent data feeds.',
    website: 'https://oraclebay.example',
    narratives: ['prediction-markets'],
    chains: ['arbitrum'],
    projectPhase: 'ESTABLISHED',
  })
  const oraclebayPool = await source(
    firstRun,
    oraclebay,
    'ON_CHAIN',
    `https://arbiscan.io/token/${evmAddress('oraclebay')}`,
    'VERIFIED',
    'One address may mint new tokens without a delay.',
  )
  await token(firstRun, oraclebay, 'arbitrum', evmAddress('oraclebay'), 'OBAY', oraclebayPool, {
    priceUsd: 0.032,
    marketCap: 9_400_000,
    fdv: 32_000_000,
    liquidityUsd: 410_000,
    volume24hUsd: 95_000,
  })
  const oraclebayRisk = await observe(
    firstRun,
    oraclebay,
    'RISK',
    'NEGATIVE',
    'FACT',
    'A single address can create new tokens at any time.',
    oraclebayPool,
  )
  const oraclebayTraders = await prove(
    firstRun,
    oraclebay,
    'ONCHAIN_ACTIVITY',
    '310 addresses traded in the last 30 days.',
    oraclebayPool,
    { name: 'traders_30d', value: 310, unit: 'addresses' },
  )
  await score(
    firstRun,
    oraclebay,
    { all: oraclebayRisk, adoption: oraclebayTraders },
    {
      investment: {
        product: 60,
        adoption: 48,
        market: 58,
        tokenomics: 25,
        competition: 45,
        team: 40,
      },
      trading: { volume: 35, liquidity: 30, marketStructure: 40, momentum: 42 },
      risk: { security: 82, liquidity: 70, holderConcentration: 78, tokenDilution: 88 },
    },
  )
  await finishDiscovery(firstRun, {
    executiveSummary:
      'Three tradable projects with real usage. Oraclebay has a serious token risk.',
    narratives: [
      { narrative: 'verifiable-ai', note: 'More apps ask for proof of AI answers.' },
      { narrative: 'privacy', note: 'Shops start to use private stablecoin payments.' },
    ],
    topInvestmentCandidates: [nullpay, veridion],
    topTradingCandidates: [nullpay],
    criticalRisks: ['Oraclebay: one address can mint tokens.'],
  })

  /* Three days ago: research on Nullpay and Oraclebay, two decisions about Nullpay */

  minutesAgo(3 * DAY + 300)
  await approve(nullpay)
  await approve(oraclebay)
  minutesAgo(3 * DAY + 240)
  const nullpayRun = (await call('start_moonshot_research', { projectId: nullpay })).runId
  const nullpaySource = await source(
    nullpayRun,
    nullpay,
    'RESEARCH',
    'https://audits.example/nullpay-2026',
    'VERIFIED',
    'No critical findings. Two medium findings are fixed.',
  )
  const nullpayFinding = await findings(
    nullpayRun,
    [
      ['TECHNOLOGY', 'POSITIVE', 'FACT', 'The payment circuit is public and was audited twice.'],
      ['TEAM', 'POSITIVE', 'EXTERNAL_OBSERVATION', 'Two founders built a payment company before.'],
      ['PRODUCT', 'POSITIVE', 'FACT', 'The checkout works with three common shop systems.'],
      ['ADOPTION', 'POSITIVE', 'FACT', '1,900 shops received payments in 30 days.', undefined],
      ['TOKENOMICS', 'NEUTRAL', 'FACT', 'Fees buy back tokens; supply is fixed at 100 million.'],
      ['MARKET', 'POSITIVE', 'INTERPRETATION', 'Demand for private business payments is growing.'],
      ['DEVELOPERS', 'NEUTRAL', 'FACT', 'Six people changed the code in the last 90 days.'],
      ['COMPETITION', 'NEGATIVE', 'INTERPRETATION', 'Large wallets could copy the feature.'],
      ['VALUATION', 'NEUTRAL', 'INTERPRETATION', 'The price is about average for its fee income.'],
      ['SECURITY', 'NEGATIVE', 'HYPOTHESIS', 'New privacy rules could force shops to stop.'],
    ],
    nullpaySource,
  )
  await score(nullpayRun, nullpay, nullpayFinding, nullpayRatings)
  await report(nullpayRun, 'PROPOSE_INVESTMENT', ['YES', 'YES', 'YES', 'UNKNOWN', 'YES', 'YES'], {
    investmentThesis:
      'Nullpay solves a real problem for shops: customers and competitors cannot read their income on-chain. Usage grows without token rewards.',
    riskSummary:
      'New privacy rules are the main risk. Liquidity is sufficient for a small position.',
    opportunities: ['Integration in a large shop system', 'Fees already buy back tokens'],
    risks: ['Privacy rules in the EU', 'Large wallets could copy the feature'],
    openQuestions: ['How many shops stay longer than three months?'],
    outcomeReason: 'Usage, audits and liquidity support a small long-term position.',
  })
  const nullpayProposal = {
    runId: nullpayRun,
    tokenId: nullpayToken,
    thesis: 'Shops use Nullpay without token rewards, and fees buy back tokens.',
    horizon: 'LONG_TERM',
    positionSizePct: 6,
    budgetUsd: 6000,
    rationale: 'A larger position because usage is proven.',
    opportunities: ['Integration in a large shop system'],
    risks: ['Privacy rules in the EU'],
    invalidationConditions: ['Fewer than 1,000 active shops in a month'],
  }
  const decide = ({ proposal }, decision, reason) =>
    decideProposal(ctx, userId, {
      proposalId: proposal.id,
      version: proposal.version,
      parametersHash: proposal.parametersHash,
      decision,
      reason,
    })
  const tooLarge = await call('create_investment_proposal', nullpayProposal)
  await finishResearch(nullpayRun, {
    missingInformation: ['Share of shops that stay longer than three months'],
  })
  minutesAgo(3 * DAY + 180)
  await decide(tooLarge, 'REJECT', 'Too large for a first position. At most 2%.')
  minutesAgo(3 * DAY + 120)
  const smaller = await call('create_investment_proposal', {
    ...nullpayProposal,
    positionSizePct: 2,
    budgetUsd: 2000,
    rationale: 'A small first position, as you asked.',
  })
  minutesAgo(3 * DAY + 60)
  await decide(smaller, 'APPROVE')

  const oraclebayRun = (await call('start_moonshot_research', { projectId: oraclebay })).runId
  const oraclebaySource = await source(
    oraclebayRun,
    oraclebay,
    'ON_CHAIN',
    `https://arbiscan.io/address/${evmAddress('oraclebay-owner')}`,
    'VERIFIED',
    'The owner address holds 61% of all tokens and may mint more.',
  )
  const oraclebayFinding = await findings(
    oraclebayRun,
    [
      ['TOKENOMICS', 'NEGATIVE', 'FACT', 'The owner address holds 61% of all tokens.'],
      ['SECURITY', 'NEGATIVE', 'FACT', 'The owner can mint tokens without a delay.'],
      ['PRODUCT', 'POSITIVE', 'FACT', 'Settled markets match the public weather data.'],
      ['TEAM', 'NEGATIVE', 'EXTERNAL_OBSERVATION', 'Nobody could confirm who the founders are.'],
    ],
    oraclebaySource,
  )
  await score(oraclebayRun, oraclebay, oraclebayFinding, {
    investment: {
      product: 58,
      adoption: 40,
      market: 55,
      tokenomics: 10,
      competition: 45,
      team: 20,
    },
    trading: { volume: 30, liquidity: 25, marketStructure: 35, momentum: 38 },
    risk: { security: 94, liquidity: 74, holderConcentration: 95, tokenDilution: 96 },
  })
  await report(oraclebayRun, 'RISK_ALERT', ['UNKNOWN', 'NO', 'NO', 'NO', 'NO', 'NO'], {
    investmentThesis: 'The product works, but the token can be diluted at any time.',
    riskSummary: 'One unknown person controls 61% of the tokens and can create more.',
    opportunities: [],
    risks: ['Unlimited minting by one address', 'Founders are not known'],
    openQuestions: ['Who controls the owner address?'],
    outcomeReason: 'One unknown address holds 61% of the tokens and can mint more.',
  })
  await finishResearch(oraclebayRun, {
    sourcesFailed: ['dune'],
    missingInformation: ['Identity of the founders', 'Developer activity'],
  })

  /* Two days ago: a failed discovery run */

  minutesAgo(2 * DAY)
  const failedRun = await startDiscovery()
  await call('fail_moonshot_discovery_run', {
    runId: failedRun,
    error: 'The web search did not answer. No source could be read.',
  })

  /* Yesterday: new projects, a user watchlist entry, research on Gridlane */

  minutesAgo(DAY + 120)
  const secondRun = await startDiscovery()
  const gridlane = await project(secondRun, {
    name: 'Gridlane',
    description: 'Home batteries sell power back to the local grid and earn tokens for it.',
    website: 'https://gridlane.example',
    githubUrl: 'https://github.com/gridlane-demo',
    narratives: ['depin'],
    chains: ['solana'],
    projectPhase: 'NEWLY_LAUNCHED',
  })
  const gridlanePool = await source(
    secondRun,
    gridlane,
    'MARKET_DATA',
    `https://dexscreener.com/solana/${solanaAddress('gridlane')}`,
    'VERIFIED',
    'Liquidity 780,000 USD, volume 210,000 USD.',
  )
  const gridlaneClaim = await source(
    secondRun,
    gridlane,
    'OFFICIAL_WEBSITE',
    'https://gridlane.example/network',
    'CONTRADICTED',
    '12,000 batteries are connected.',
  )
  const gridlaneMap = await source(
    secondRun,
    gridlane,
    'RESEARCH',
    'https://grid-data.example/batteries',
    'VERIFIED',
    '3,400 batteries sent data in the last week.',
  )
  await token(secondRun, gridlane, 'solana', solanaAddress('gridlane'), 'GRID', gridlanePool, {
    priceUsd: 0.0042,
    marketCap: 4_200_000,
    fdv: 42_000_000,
    liquidityUsd: 780_000,
    volume24hUsd: 210_000,
    holderCount: 2_950,
  })
  await observe(
    secondRun,
    gridlane,
    'PRODUCT',
    'POSITIVE',
    'PROJECT_CLAIM',
    'The project says that 12,000 batteries are connected.',
    gridlaneClaim,
  )
  const gridlaneFact = await observe(
    secondRun,
    gridlane,
    'ONCHAIN_ACTIVITY',
    'NEGATIVE',
    'FACT',
    'Only 3,400 batteries sent data in the last week.',
    gridlaneMap,
  )
  const gridlaneRatings = {
    investment: { technology: 62, team: 66, product: 60, adoption: 45, market: 76 },
    trading: { momentum: 70, volume: 52, liquidity: 44, socialMomentum: 74, catalysts: 60 },
    risk: { security: 40, liquidity: 55, holderConcentration: 50, tokenDilution: 52 },
  }
  const gridlaneBatteries = await prove(
    secondRun,
    gridlane,
    'ONCHAIN_ACTIVITY',
    '3,400 batteries are active per week.',
    gridlaneMap,
    { name: 'active_batteries', value: 3400, unit: 'batteries' },
  )
  const gridlaneTeam = await prove(
    secondRun,
    gridlane,
    'TEAM',
    'Three founders are named and worked for a power company.',
    gridlaneMap,
  )
  const gridlaneProof = { all: gridlaneFact, adoption: gridlaneBatteries, team: gridlaneTeam }
  await score(secondRun, gridlane, gridlaneProof, gridlaneRatings)

  const paylet = await project(secondRun, {
    name: 'Paylet',
    description: 'Spending limits and receipts for AI agents that pay for online services.',
    website: 'https://paylet.example',
    githubUrl: 'https://github.com/paylet-demo',
    socialUrls: ['https://x.com/paylet_demo'],
    narratives: ['agentic-payments', 'ai-agents'],
    chains: ['base'],
    projectPhase: 'TESTNET',
  })
  const payletRepo = await source(
    secondRun,
    paylet,
    'GITHUB',
    'https://github.com/paylet-demo/paylet',
    'VERIFIED',
    '214 commits by 5 people in the last 90 days.',
  )
  const payletFact = await observe(
    secondRun,
    paylet,
    'DEVELOPER_ACTIVITY',
    'POSITIVE',
    'FACT',
    'Five people made 214 commits in the last 90 days.',
    payletRepo,
  )
  await observe(
    secondRun,
    paylet,
    'OPEN_QUESTION',
    'NEUTRAL',
    'HYPOTHESIS',
    'Will there be a token at all?',
  )
  const payletTeam = await prove(
    secondRun,
    paylet,
    'TEAM',
    'Both founders are named and worked on payment software.',
    payletRepo,
  )
  await score(
    secondRun,
    paylet,
    { all: payletFact, team: payletTeam },
    {
      investment: { technology: 78, team: 64, product: 70, developerActivity: 86, market: 80 },
      risk: { security: 45, teamTransparency: 30 },
    },
  )

  const moonpup = await project(secondRun, {
    name: 'Moonpup AI',
    description: 'Claims to be a trading agent. No code or product can be found.',
    website: 'https://moonpup-ai.example',
    narratives: ['ai-agents'],
    chains: ['solana'],
    projectPhase: 'NEWLY_LAUNCHED',
  })
  await call('reject_moonshot_project', {
    runId: secondRun,
    projectId: moonpup,
    reason: 'The website is copied from another project and there is no code.',
  })
  await finishDiscovery(
    secondRun,
    {
      executiveSummary: 'Two new projects worth a look. One copy was sorted out.',
      narratives: [{ narrative: 'agentic-payments', note: 'Several teams build payment limits.' }],
      topInvestmentCandidates: [gridlane],
      topTradingCandidates: [gridlane],
      watchlistCandidates: [paylet],
      criticalRisks: ['Gridlane reports more batteries than independent data shows.'],
      missingData: ['Paylet: no token information'],
      screenedOut: [
        { name: 'Coinrush', reason: 'Only social media posts. No code and no named team.' },
      ],
    },
    { sourcesFailed: ['dune'], errors: ['Dune did not answer three times.'] },
  )
  minutesAgo(DAY)
  await setWatchlistAsUser(ctx, userId, { projectId: paylet, watchlisted: true })
  await approve(gridlane)
  const gridlaneRun = (await call('start_moonshot_research', { projectId: gridlane })).runId
  const gridlaneSource = await source(
    gridlaneRun,
    gridlane,
    'RESEARCH',
    'https://grid-data.example/report',
    'VERIFIED',
    'Income per battery fell by 18% in one quarter.',
  )
  const gridlaneFinding = await findings(
    gridlaneRun,
    CATEGORIES.map((category) => [
      category,
      ['ADOPTION', 'VALUATION'].includes(category) ? 'NEGATIVE' : 'NEUTRAL',
      'FACT',
      {
        TECHNOLOGY: 'The device software is public and signed.',
        TEAM: 'Three founders worked for a power company.',
        PRODUCT: 'The devices are for sale in two countries.',
        ADOPTION: '3,400 active batteries, not 12,000 as claimed.',
        TOKENOMICS: '10% of the tokens are in circulation.',
        MARKET: 'Grid operators already pay for this service.',
        DEVELOPERS: 'Four people changed the code in the last 90 days.',
        COMPETITION: 'Two larger networks offer the same.',
        VALUATION: 'The full value is ten times the market cap.',
        SECURITY: 'An audit of the reward contract is missing.',
      }[category],
    ]),
    gridlaneSource,
  )
  await score(gridlaneRun, gridlane, gridlaneFinding, gridlaneRatings)
  await report(gridlaneRun, 'WATCH', ['YES', 'UNKNOWN', 'NO', 'UNKNOWN', 'NO', 'UNKNOWN'], {
    investmentThesis: 'A useful product, but the network is smaller than the project says.',
    riskSummary: 'Many tokens are still locked and the reward contract has no audit.',
    opportunities: ['Launch in a third country'],
    risks: ['90% of the tokens are still locked', 'Wrong figures from the project'],
    openQuestions: ['When does the audit finish?'],
    outcomeReason: 'Wait until active batteries grow and the audit is published.',
  })
  await finishResearch(gridlaneRun)

  /* This morning: changes, a project without a score, open orders and an open proposal */

  minutesAgo(170)
  const todayRun = await startDiscovery()
  const gridlaneUnlock = await source(
    todayRun,
    gridlane,
    'ON_CHAIN',
    `https://solscan.io/token/${solanaAddress('gridlane')}`,
    'VERIFIED',
    'Unlock of 120,000,000 GRID in 9 days.',
  )
  await project(todayRun, {
    projectId: gridlane,
    name: 'Gridlane',
    description: 'Home batteries sell power back to the local grid and earn tokens for it.',
    narratives: ['depin'],
    chains: ['solana'],
    projectPhase: 'NEWLY_LAUNCHED',
    changeSummary: 'A large token unlock was announced for next week.',
  })
  const gridlaneRisk = await observe(
    todayRun,
    gridlane,
    'TOKEN_UNLOCKS',
    'NEGATIVE',
    'FACT',
    '120 million GRID, more than the current supply, unlock in 9 days.',
    gridlaneUnlock,
  )
  await score(
    todayRun,
    gridlane,
    { ...gridlaneProof, all: gridlaneRisk },
    {
      ...gridlaneRatings,
      risk: { security: 48, liquidity: 72, holderConcentration: 66, tokenDilution: 95 },
    },
  )
  const cipherfold = await project(todayRun, {
    name: 'Cipherfold',
    description: 'Lets companies compute on encrypted data without decrypting it.',
    website: 'https://cipherfold.example',
    githubUrl: 'https://github.com/cipherfold-demo',
    narratives: ['fhe-mpc', 'decentralized-computing'],
    chains: ['ethereum'],
    projectPhase: 'PRE_TOKEN',
  })
  const rentora = await project(todayRun, {
    name: 'Rentora',
    description: 'Shares in rental homes that pay out rent every month.',
    website: 'https://rentora.example',
    narratives: ['rwa'],
    chains: ['polygon'],
    projectPhase: 'PRE_LAUNCH',
  })
  for (const [id, url, text, rating] of [
    [cipherfold, 'https://github.com/cipherfold-demo/core', 'Public code with 1,300 tests.', 77],
    [rentora, 'https://github.com/rentora-demo/contracts', 'Contracts for rent payouts.', 57],
  ]) {
    const repo = await source(todayRun, id, 'GITHUB', url, 'VERIFIED', text)
    const fact = await observe(
      todayRun,
      id,
      'DEVELOPER_ACTIVITY',
      'POSITIVE',
      'FACT',
      `The code is public. ${text}`,
      repo,
    )
    const team = await prove(todayRun, id, 'TEAM', 'The founders are named.', repo)
    await score(
      todayRun,
      id,
      { all: fact, team },
      {
        investment: {
          technology: rating,
          team: rating - 4,
          product: rating - 9,
          developerActivity: rating + 5,
          market: rating,
        },
      },
    )
  }
  const stackmesh = await project(todayRun, {
    name: 'Stackmesh',
    description: 'Wants to rent out unused office computers. Little is known so far.',
    website: 'https://stackmesh.example',
    narratives: ['decentralized-computing'],
    chains: [],
    projectPhase: 'PRE_LAUNCH',
  })
  await finishDiscovery(todayRun, {
    executiveSummary: 'Three new projects. Gridlane has a large token unlock next week.',
    narratives: [{ narrative: 'fhe-mpc', note: 'Companies start to test encrypted computing.' }],
    changedProjects: [{ projectId: gridlane, change: 'Token unlock in 9 days.' }],
    watchlistCandidates: [cipherfold],
    criticalRisks: ['Gridlane: more tokens unlock than are in circulation.'],
    missingData: ['Stackmesh: no blockchain, no team, no code'],
  })

  minutesAgo(150)
  await approve(veridion)
  const veridionRun = (await call('start_moonshot_research', { projectId: veridion })).runId
  const veridionSource = await source(
    veridionRun,
    veridion,
    'ON_CHAIN',
    `https://basescan.org/address/${evmAddress('veridion-verifier')}`,
    'VERIFIED',
    '58,000 proofs in 30 days, from 37 different apps.',
  )
  const veridionDocs = await source(
    veridionRun,
    veridion,
    'DOCUMENTATION',
    'https://veridion-proofs.example/docs/token',
    'PROJECT_REPORTED',
    'Team tokens unlock over 36 months, starting in March 2027.',
  )
  const veridionToken = await token(
    veridionRun,
    veridion,
    'base',
    evmAddress('veridion'),
    'VRDN',
    veridionSource,
    {
      priceUsd: 0.196,
      marketCap: 26_500_000,
      fdv: 196_000_000,
      liquidityUsd: 3_150_000,
      volume24hUsd: 1_480_000,
      circulatingSupply: 135_000_000,
      totalSupply: 1_000_000_000,
      maxSupply: 1_000_000_000,
      holderCount: 8_420,
    },
  )
  for (const [agentId, task, result] of [
    ['technology', 'Review code and audits', 'Clean code and one audit without critical findings.'],
    ['onchain', 'Check holders and contract rights', 'The ten largest holders own 38%.'],
    ['market', 'Check liquidity and competitors', 'Liquidity is enough for small positions.'],
  ]) {
    const { runId } = await call('start_moonshot_agent_run', {
      agentId,
      task,
      parentRunId: veridionRun,
    })
    await call('complete_moonshot_agent_run', { runId, result })
  }
  const veridionFinding = await findings(
    veridionRun,
    [
      ['TECHNOLOGY', 'POSITIVE', 'FACT', 'A proof takes 4 seconds, half as long as in June.'],
      ['TEAM', 'POSITIVE', 'EXTERNAL_OBSERVATION', 'Two researchers published on this topic.'],
      ['PRODUCT', 'POSITIVE', 'FACT', '37 apps use the verifier contract.'],
      ['ADOPTION', 'POSITIVE', 'FACT', '58,000 proofs in 30 days, 41% more than before.'],
      [
        'TOKENOMICS',
        'NEGATIVE',
        'PROJECT_CLAIM',
        'The project says that team tokens unlock from March 2027.',
        veridionDocs,
      ],
      ['MARKET', 'POSITIVE', 'INTERPRETATION', 'Rules for AI could make such proofs necessary.'],
      ['DEVELOPERS', 'POSITIVE', 'FACT', 'Nine people changed the code in the last 90 days.'],
      ['COMPETITION', 'NEUTRAL', 'INTERPRETATION', 'Two rivals are faster but not public.'],
      ['VALUATION', 'NEGATIVE', 'INTERPRETATION', 'The full value is seven times the market cap.'],
      ['SECURITY', 'NEUTRAL', 'HYPOTHESIS', 'A second audit may find problems in the new prover.'],
    ],
    veridionSource,
  )
  await score(veridionRun, veridion, veridionFinding, {
    investment: {
      technology: 86,
      team: 76,
      product: 80,
      adoption: 78,
      developerActivity: 82,
      market: 80,
      tokenomics: 52,
      competition: 64,
      valuation: 50,
      earlyOpportunity: 78,
    },
    trading: { momentum: 66, volume: 64, liquidity: 68, marketStructure: 60, catalysts: 70 },
    risk: {
      security: 32,
      liquidity: 34,
      holderConcentration: 42,
      tokenDilution: 62,
      teamTransparency: 24,
      volatility: 58,
    },
  })
  await report(veridionRun, 'PROPOSE_INVESTMENT', ['YES', 'YES', 'YES', 'UNKNOWN', 'YES', 'YES'], {
    investmentThesis:
      'Apps pay for proofs today, and usage grew by 41% in a month. Veridion is one of few teams with a public, working product.',
    riskSummary: 'Most tokens are still locked. Unlocks from March 2027 can press the price.',
    opportunities: ['Rules that ask for proof of AI answers', 'Proof time was cut in half'],
    risks: ['Token unlocks from March 2027', 'Faster rivals'],
    openQuestions: ['How much do the 37 apps pay?'],
    outcomeReason: 'Growing real usage and enough liquidity for a small position.',
  })
  await call('create_investment_proposal', {
    runId: veridionRun,
    tokenId: veridionToken,
    thesis: 'Apps pay for proofs today, and usage grew by 41% in a month.',
    horizon: 'MEDIUM_TERM',
    positionSizePct: 1.5,
    budgetUsd: 1500,
    rationale: 'Small, because most tokens are still locked. Review before the unlock in March.',
    entryConditions: 'In two parts, one week apart.',
    opportunities: ['Rules that ask for proof of AI answers', 'Proof time was cut in half'],
    risks: ['Token unlocks from March 2027', 'Faster rivals'],
    invalidationConditions: ['Fewer than 30,000 proofs in a month', 'A critical audit finding'],
  })
  await finishResearch(veridionRun, { missingInformation: ['Income per app'] })

  minutesAgo(60)
  await approve(rentora)
  const rentoraRun = (await call('start_moonshot_research', { projectId: rentora })).runId
  await call('fail_moonshot_research', {
    runId: rentoraRun,
    error: 'The land register could not be reached.',
    retryable: true,
  })
  const { runId: monitoring } = await call('start_moonshot_agent_run', {
    agentId: 'monitoring',
    task: 'Check projects on the watchlist',
  })
  await call('complete_moonshot_agent_run', {
    runId: monitoring,
    result: 'Gridlane: token unlock in 9 days. Paylet: no change.',
  })

  minutesAgo(20)
  await requestFurtherResearch(ctx, dispatcher, userId, {
    projectId: cipherfold,
    question: 'Who are the first paying customers?',
  })
  const cipherfoldRun = (await call('start_moonshot_research', { projectId: cipherfold })).runId
  minutesAgo(5)
  const cipherfoldSource = await source(
    cipherfoldRun,
    cipherfold,
    'GITHUB',
    'https://github.com/cipherfold-demo/core/releases',
    'VERIFIED',
    'Version 0.9 is twelve times faster than version 0.7.',
  )
  await findings(
    cipherfoldRun,
    [
      ['TECHNOLOGY', 'POSITIVE', 'FACT', 'The newest version is twelve times faster.'],
      ['DEVELOPERS', 'POSITIVE', 'FACT', 'Eleven people work on the code.'],
      ['TEAM', 'NEUTRAL', 'EXTERNAL_OBSERVATION', 'The founders come from two universities.'],
    ],
    cipherfoldSource,
  )
  await mcp.close()
  return {
    veridion,
    nullpay,
    oraclebay,
    gridlane,
    paylet,
    moonpup,
    cipherfold,
    rentora,
    stackmesh,
  }
}
