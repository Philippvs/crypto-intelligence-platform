import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'

import type { AnalysisService } from '../domain/analyses/service'
import type { CoinMarketCapService } from '../domain/coinmarketcap/service'
import type { DefiLlamaService } from '../domain/defillama/service'
import type { DexScreenerService } from '../domain/dexscreener/service'
import { POOL_LISTS } from '../domain/geckoterminal/client'
import type { GeckoTerminalService } from '../domain/geckoterminal/service'
import type { GitHubService } from '../domain/github/service'
import type { GoPlusService } from '../domain/goplus/service'
import type { MarketService } from '../domain/market/service'
import type { MoonshotContext } from '../domain/moonshot/context'
import type { TelegramService } from '../domain/telegram/service'
import type { TradeSetupService } from '../domain/tradeSetups/service'
import type { YoutubeService } from '../domain/youtube/service'
import { getAppInfo } from './appInfo'
import {
  MCP_SERVER_NAME,
  MCP_SERVER_VERSION,
  MCP_TOOL_CHECK_TOKEN_SECURITY,
  MCP_TOOL_COMPARE_ZONES_TO_MARKET,
  MCP_TOOL_FETCH_ANALYST_VIDEOS,
  MCP_TOOL_FETCH_TELEGRAM_MESSAGES,
  MCP_TOOL_GET_APP_INFO,
  MCP_TOOL_GET_CMC_MARKET,
  MCP_TOOL_GET_DEFI_PROTOCOL,
  MCP_TOOL_LIST_GROWING_PROTOCOLS,
  MCP_TOOL_GET_DEX_PRICE_HISTORY,
  MCP_TOOL_GET_DEX_TOKEN_MARKET,
  MCP_TOOL_GET_GITHUB_ACTIVITY,
  MCP_TOOL_GET_SPOT_PRICE,
  MCP_TOOL_GET_TOKEN_PROFILE,
  MCP_TOOL_LIST_ANALYSES,
  MCP_TOOL_LIST_DEX_POOLS,
  MCP_TOOL_LIST_TELEGRAM_MESSAGES,
  MCP_TOOL_LIST_TRADE_SETUPS,
  MCP_TOOL_SAVE_ANALYSIS,
  MCP_TOOL_SAVE_TRADE_SETUPS,
  MCP_TOOL_SEARCH_DEX_TOKENS,
} from './constants'
import { registerMoonshotTools } from './moonshotTools'
import { errorToolResult, jsonToolResult } from './toolResult'

export type McpServerDeps = {
  youtubeService: YoutubeService
  dexScreenerService: DexScreenerService
  coinMarketCapService: CoinMarketCapService
  defiLlamaService: DefiLlamaService
  goPlusService: GoPlusService
  geckoTerminalService: GeckoTerminalService
  gitHubService: GitHubService
  analysisService: AnalysisService
  marketService: MarketService
  telegramService: TelegramService
  tradeSetupService: TradeSetupService
  moonshot: MoonshotContext
}

export function createMcpServer(deps: McpServerDeps): McpServer {
  const server = new McpServer({
    name: MCP_SERVER_NAME,
    version: MCP_SERVER_VERSION,
  })

  server.registerTool(
    MCP_TOOL_GET_APP_INFO,
    {
      title: 'Get app info',
      description:
        'Returns Crypto Intelligence Platform MCP server metadata (name, version, environment, timestamp).',
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async () => jsonToolResult(getAppInfo()),
  )

  server.registerTool(
    MCP_TOOL_FETCH_ANALYST_VIDEOS,
    {
      title: 'Fetch analyst videos',
      description:
        'Deterministically fetches the latest More Crypto YouTube videos matching a query (e.g. XRP, BTC, ETH), upserts metadata and descriptions into Firestore, and returns them. Does not use AI.',
      inputSchema: {
        query: z
          .string()
          .min(1)
          .describe('Search query within the More Crypto channel, e.g. "BTC" or "XRP"'),
        limit: z
          .number()
          .int()
          .min(1)
          .max(10)
          .optional()
          .describe('Number of videos to fetch (default 5, max 10)'),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true,
      },
    },
    async ({ query, limit }) => {
      try {
        const result = await deps.youtubeService.fetchAndStoreAnalystVideos({ query, limit })
        return jsonToolResult(result)
      } catch (error) {
        return errorToolResult(error instanceof Error ? error.message : 'YouTube fetch failed')
      }
    },
  )

  server.registerTool(
    MCP_TOOL_FETCH_TELEGRAM_MESSAGES,
    {
      title: 'Fetch Telegram channel messages',
      description:
        'Fetches recent text messages from a Telegram channel you already belong to (User API session), upserts them into Firestore, and returns them. Prefer @username or numeric -100… id. If you pass a display title (e.g. "Signals Channel MCO"), the server searches your joined dialogs by title. Does not use AI.',
      inputSchema: {
        channel: z
          .string()
          .min(1)
          .describe(
            'Channel @username, numeric -100… id, or exact/unique display title from your dialogs (e.g. "Signals Channel MCO")',
          ),
        limit: z
          .number()
          .int()
          .min(1)
          .max(50)
          .optional()
          .describe('Number of recent text messages to fetch (default 20, max 50)'),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true,
      },
    },
    async ({ channel, limit }) => {
      try {
        const result = await deps.telegramService.fetchAndStoreChannelMessages({ channel, limit })
        return jsonToolResult(result)
      } catch (error) {
        return errorToolResult(error instanceof Error ? error.message : 'Telegram fetch failed')
      }
    },
  )

  server.registerTool(
    MCP_TOOL_LIST_TELEGRAM_MESSAGES,
    {
      title: 'List stored Telegram messages',
      description:
        'Lists previously stored Telegram channel messages from Firestore (no live Telegram call). Use channelId from a prior fetch_telegram_messages result.',
      inputSchema: {
        channelId: z
          .string()
          .min(1)
          .describe('Numeric Telegram channel id as returned by fetch_telegram_messages'),
        limit: z
          .number()
          .int()
          .min(1)
          .max(50)
          .optional()
          .describe('Max messages to return (default 20, max 50)'),
      },
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ channelId, limit }) => {
      try {
        const result = await deps.telegramService.listStoredChannelMessages({ channelId, limit })
        return jsonToolResult(result)
      } catch (error) {
        return errorToolResult(
          error instanceof Error ? error.message : 'List Telegram messages failed',
        )
      }
    },
  )

  server.registerTool(
    MCP_TOOL_LIST_ANALYSES,
    {
      title: 'List analyses',
      description:
        'Lists previously saved analyses for an asset (XRP, BTC, ETH, …), newest first. Use before writing a new analysis to compare history.',
      inputSchema: {
        asset: z.string().min(1).describe('Asset symbol, e.g. BTC or XRP'),
        limit: z
          .number()
          .int()
          .min(1)
          .max(50)
          .optional()
          .describe('Max analyses to return (default 10)'),
      },
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ asset, limit }) => {
      try {
        const analyses = await deps.analysisService.listAnalyses({ asset, limit })
        return jsonToolResult({ asset: asset.trim().toUpperCase(), analyses })
      } catch (error) {
        return errorToolResult(error instanceof Error ? error.message : 'List analyses failed')
      }
    },
  )

  server.registerTool(
    MCP_TOOL_SAVE_ANALYSIS,
    {
      title: 'Save analysis',
      description:
        'Validates and appends a new structured market analysis. Never overwrites previous analyses. Keep prose short for the dashboard: summary≤280, thesis≤500, horizon.reason≤200, ≤8 priceZones with short labels/notes, ≤2 scenarios, comparison.narrative≤400 (deltas only) or null. priceZones MUST use low/high. Set timeframe only when MCO named a chart (30m/4h/1d/1w); omit when unsure — never "not specified". Set horizon:{kind,reason}.',
      inputSchema: {
        analysis: z
          .record(z.string(), z.unknown())
          .describe(
            'Analysis object. Required: asset, analyst, sourceVideoIds, analyzedAt, marketBias, summary, thesis, priceZones[{kind,low,high?,timeframe?}]. Optional: horizon:{kind,reason}, scenarios, conditions, invalidationLevels, comparison:{narrative} or null.',
          ),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    async ({ analysis }) => {
      try {
        const saved = await deps.analysisService.saveAnalysis(analysis)
        return jsonToolResult({ saved })
      } catch (error) {
        return errorToolResult(error instanceof Error ? error.message : 'Save analysis failed')
      }
    },
  )

  server.registerTool(
    MCP_TOOL_SAVE_TRADE_SETUPS,
    {
      title: 'Save trade setups',
      description:
        'Validates and saves structured trade setups for the Setups desk. Multiple setups per asset OK. Optional id: updates if known, otherwise creates with that id. sourceMessageIds may be strings or numbers. Long stop may equal entryLow; short stop may equal entryHigh. Incomplete (missing stop/targets) allowed; bad geometry rejected. note ≤160 chars.',
      inputSchema: {
        setups: z
          .array(z.record(z.string(), z.unknown()))
          .min(1)
          .describe(
            'Array of setups. Required: asset, direction, entryLow, entryHigh, confidence, sourceChannel, sourceMessageIds, sourceMessageAt, analyzedAt. Optional: id, stop, targets, timeframe, status, note.',
          ),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    async ({ setups }) => {
      try {
        const result = await deps.tradeSetupService.saveTradeSetups(setups)
        return jsonToolResult(result)
      } catch (error) {
        return errorToolResult(error instanceof Error ? error.message : 'Save trade setups failed')
      }
    },
  )

  server.registerTool(
    MCP_TOOL_LIST_TRADE_SETUPS,
    {
      title: 'List trade setups',
      description:
        'Lists trade setup heads (default statuses ACTIVE + TRIGGERED). Optional asset filter. Does not return revision history.',
      inputSchema: {
        asset: z.string().optional().describe('Optional asset filter, e.g. BTC'),
        statuses: z
          .array(z.enum(['ACTIVE', 'TRIGGERED', 'INVALIDATED', 'EXPIRED', 'COMPLETED']))
          .optional()
          .describe('Status filter (default ACTIVE, TRIGGERED)'),
        limit: z.number().int().min(1).max(100).optional().describe('Max rows (default 50)'),
      },
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ asset, statuses, limit }) => {
      try {
        const setups = await deps.tradeSetupService.listTradeSetups({ asset, statuses, limit })
        return jsonToolResult({ setups })
      } catch (error) {
        return errorToolResult(error instanceof Error ? error.message : 'List trade setups failed')
      }
    },
  )

  server.registerTool(
    MCP_TOOL_GET_SPOT_PRICE,
    {
      title: 'Get spot price',
      description:
        'Fetches the current spot price for an asset from Binance public market data (deterministic, no AI). Default quote is USDT. Set persist=true to store a snapshot in Firestore.',
      inputSchema: {
        asset: z.string().min(1).describe('Asset symbol, e.g. BTC or XRP'),
        quote: z.enum(['USDT', 'USD']).optional().describe('Quote currency (default USDT)'),
        persist: z
          .boolean()
          .optional()
          .describe('If true, append a marketSnapshots document (default false)'),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true,
      },
    },
    async ({ asset, quote, persist }) => {
      try {
        const result = await deps.marketService.getSpotPrice({ asset, quote, persist })
        return jsonToolResult(result)
      } catch (error) {
        return errorToolResult(error instanceof Error ? error.message : 'Spot price fetch failed')
      }
    },
  )

  server.registerTool(
    MCP_TOOL_COMPARE_ZONES_TO_MARKET,
    {
      title: 'Compare analysis zones to market',
      description:
        'Loads an analysis (by id or latest for the asset), fetches the live spot price, and deterministically compares each price zone (below/inside/above + distance). No AI interpretation.',
      inputSchema: {
        asset: z.string().min(1).describe('Asset symbol, e.g. BTC or XRP'),
        analysisId: z
          .string()
          .optional()
          .describe('Specific analysis id; defaults to the latest analysis for the asset'),
        quote: z.enum(['USDT', 'USD']).optional().describe('Quote currency (default USDT)'),
        persist: z
          .boolean()
          .optional()
          .describe('If true, also store a market snapshot (default false)'),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true,
      },
    },
    async ({ asset, analysisId, quote, persist }) => {
      try {
        const result = await deps.marketService.compareZonesToMarket({
          asset,
          analysisId,
          quote,
          persist,
        })
        return jsonToolResult(result)
      } catch (error) {
        return errorToolResult(error instanceof Error ? error.message : 'Zone comparison failed')
      }
    },
  )

  const marketDataAnnotations = {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: true,
  }

  server.registerTool(
    MCP_TOOL_SEARCH_DEX_TOKENS,
    {
      title: 'Search DEX tokens',
      description:
        'Searches DEX Screener by name, symbol or contract address and returns matching tokens with chain, contractAddress, price, liquidity, volume and link, most liquid first. Many tokens copy the name of another one: names, symbols and even high liquidity never prove that a token is the real one, so compare contractAddress with the official site. The list can be incomplete and its sums cover only the pools of this search; use get_dex_token_market for the figures of one token. Read-only, stores nothing.',
      inputSchema: {
        query: z.string().trim().min(1).max(200).describe('Name, symbol or contract address'),
        limit: z
          .number()
          .int()
          .min(1)
          .max(30)
          .optional()
          .describe('Number of tokens (default 10, max 30)'),
      },
      annotations: marketDataAnnotations,
    },
    async ({ query, limit }) => {
      try {
        return jsonToolResult(await deps.dexScreenerService.searchTokens({ query, limit }))
      } catch (error) {
        return errorToolResult(error instanceof Error ? error.message : 'DEX Screener failed')
      }
    },
  )

  server.registerTool(
    MCP_TOOL_GET_DEX_TOKEN_MARKET,
    {
      title: 'Get DEX token market',
      description:
        'Returns DEX Screener figures for one token on one chain: priceUsd, marketCapUsd, fdvUsd, liquidityUsd, volume24hUsd, buys24h, sells24h, oldestPoolCreatedAt, asOf and url. Price, market cap and FDV come from the most liquid pool; liquidity, volume, buys and sells are sums over the pools found in which the token is the base token. Figures cover DEX pools on this chain only, not centralized exchanges. null means unknown, not 0. If poolsMayBeMissing is true, the sums are a lower bound. If marketCapUsd equals fdvUsd, check the circulating supply elsewhere. poolAddresses lists all pools that hold the token; none of them is a single seller. found false means DEX Screener knows no such pool. Read-only.',
      inputSchema: {
        chain: z
          .string()
          .trim()
          .min(1)
          .max(60)
          .describe('For example ethereum, base or solana; other:<name> for a chain not listed'),
        contractAddress: z.string().trim().min(1).max(300),
      },
      annotations: marketDataAnnotations,
    },
    async ({ chain, contractAddress }) => {
      try {
        return jsonToolResult(
          await deps.dexScreenerService.getTokenMarket({ chain, contractAddress }),
        )
      } catch (error) {
        return errorToolResult(error instanceof Error ? error.message : 'DEX Screener failed')
      }
    },
  )

  server.registerTool(
    MCP_TOOL_GET_CMC_MARKET,
    {
      title: 'Get CoinMarketCap market',
      description:
        'Returns CoinMarketCap figures: rank, priceUsd, marketCapUsd, fdvUsd, total 24h volume over all listed exchanges with its CEX and DEX parts, circulating, total and max supply, price changes, asOf and url. Give exactly one of contractAddress (safest), slug or symbol. A symbol can match several coins, best rank first: compare platform.contractAddress with the official site. null means unknown or not verified by CoinMarketCap, not 0. selfReported fields are claims of the project. platform names only the main chain; use get_dex_token_market for liquidity on one chain. found false means no match. Costs credits of a limited plan: look up each coin once per run. Read-only.',
      inputSchema: {
        contractAddress: z.string().trim().min(1).max(300).optional(),
        slug: z
          .string()
          .trim()
          .min(1)
          .max(120)
          .optional()
          .describe('Last part of the coinmarketcap.com/currencies/… address'),
        symbol: z.string().trim().min(1).max(30).optional().describe('For example ETH'),
      },
      annotations: marketDataAnnotations,
    },
    async (input) => {
      try {
        return jsonToolResult(await deps.coinMarketCapService.getMarket(input))
      } catch (error) {
        return errorToolResult(error instanceof Error ? error.message : 'CoinMarketCap failed')
      }
    },
  )

  server.registerTool(
    MCP_TOOL_GET_DEFI_PROTOCOL,
    {
      title: 'Get DeFi protocol',
      description:
        'Returns DefiLlama usage figures of one project: tvlUsd with its changes and methodology, fees (paid by users), revenue (kept by the protocol), holdersRevenue (share for token holders) and dexVolume, each for 24h, 7d, 30d and 1 year, and averageMonthBeforeUsd: an average month within the 90 days before the last 30, so compare last30dUsd with it (null: too young), activeDays: days with a figure above 0, and methodology: where the money comes from (null: not described), plus chains, versions, asOf and url. Give exactly one of contractAddress (token address, safest) or name. Only an exact name matches; similar names come back in otherMatches with symbol and address, for example "EVAA Protocol" for "EVAA". DefiLlama often knows only the address on one chain. All versions of a project are added up; borrowed and staked amounts are not part of tvlUsd. null means DefiLlama does not track the figure, not 0; failedMetrics names figures that could not be loaded. found false means the project is not listed, which is normal for young projects and says nothing about its quality. Read-only.',
      inputSchema: {
        contractAddress: z.string().trim().min(1).max(300).optional(),
        name: z
          .string()
          .trim()
          .min(1)
          .max(120)
          .optional()
          .describe('Project name or the last part of its defillama.com/protocol/… address'),
      },
      annotations: marketDataAnnotations,
    },
    async (input) => {
      try {
        return jsonToolResult(await deps.defiLlamaService.getProtocol(input))
      } catch (error) {
        return errorToolResult(error instanceof Error ? error.message : 'DefiLlama failed')
      }
    },
  )

  server.registerTool(
    MCP_TOOL_LIST_GROWING_PROTOCOLS,
    {
      title: 'List growing protocols',
      description:
        'Searches all projects on DefiLlama for small ones (or those between minMarketCapUsd and maxMarketCapUsd) with a token whose users paid at least 25 percent more fees in the last 30 days than in the 30 days before, and whose last week kept that pace. Strongest growth first; growthPercent null means new, without earlier fees. Each entry has website, symbol, chain and contractAddress (often of one chain only; null: find it by symbol and check the official site), marketCapUsd (null: unknown, so check it), tvlUsd, fees, averageMonth1yUsd and feeMultiple (market cap divided by yearly fees, low is cheap). These are candidates, not recommendations: growth can come from one large user, rewards or a single event, and a month far below averageMonth1yUsd is only a recovery. matches counts all hits, withoutToken those without a known token. Read-only.',
      inputSchema: {
        minFees30dUsd: z.number().min(1000).max(1e9).optional().describe('Default 10,000'),
        minGrowthPercent: z.number().min(0).max(10_000).optional().describe('Default 25'),
        minMarketCapUsd: z
          .number()
          .min(0)
          .max(1e12)
          .optional()
          .describe('Leaves out smaller projects and those with an unknown market cap'),
        maxMarketCapUsd: z
          .number()
          .min(100_000)
          .max(1e12)
          .optional()
          .describe('Default 100 million'),
        limit: z.number().int().min(1).max(100).optional().describe('Default 50'),
      },
      annotations: marketDataAnnotations,
    },
    async (input) => {
      try {
        return jsonToolResult(await deps.defiLlamaService.listGrowing(input))
      } catch (error) {
        return errorToolResult(error instanceof Error ? error.message : 'DefiLlama failed')
      }
    },
  )

  server.registerTool(
    MCP_TOOL_CHECK_TOKEN_SECURITY,
    {
      title: 'Check token security',
      description:
        'Checks one token with GoPlus Security: critical findings (for example it cannot be sold, or balances can be changed), warnings (for example mintable or pausable), buy, sell and transfer tax in percent, owner, creatorPercent, holderCount, topHolders with their share and centralized exchanges. No finding does NOT mean safe: fake tokens can have a clean contract, so also look at holderCount, creatorPercent and whether contractAddress is the official one. unknownChecks have no result and did not pass; for proxy contracts GoPlus skips most checks. Warnings are normal for some serious tokens, such as stablecoins; owner rights matter little if owner.status is NONE, and BRIDGE is the official bridge of the chain. topHoldersPercent includes exchanges, pools and locked tokens. null means unknown, not 0. isPartial true: call again after a minute. found false: GoPlus does not know the token. Read-only.',
      inputSchema: {
        chain: z.string().trim().min(1).max(60).describe('For example ethereum, base or solana'),
        contractAddress: z.string().trim().min(1).max(300),
      },
      annotations: marketDataAnnotations,
    },
    async (input) => {
      try {
        return jsonToolResult(await deps.goPlusService.checkToken(input))
      } catch (error) {
        return errorToolResult(error instanceof Error ? error.message : 'GoPlus failed')
      }
    },
  )

  const geckoLimit =
    'GeckoTerminal allows about 10 calls per minute; if it is used up, wait one minute and repeat the call. Read-only.'
  const tokenFields = {
    chain: z.string().trim().min(1).max(60).describe('For example ethereum, base or solana'),
    contractAddress: z.string().trim().min(1).max(300),
  }

  server.registerTool(
    MCP_TOOL_LIST_DEX_POOLS,
    {
      title: 'List DEX pools',
      description: `Finds tokens you do not know yet. Returns up to 20 GeckoTerminal pools per page: trending (last 24 hours), new (just created) or top (most used, needs a chain), each with chain, contractAddress, price, market cap, FDV, liquidity, volume, price changes, trades24h and uniqueTraders24h. Trending means attention, not quality. Many trades by few traders point to faked volume. The same token can appear with several pools. Pools below minLiquidityUsd are only counted in belowMinLiquidity. null means unknown, not 0. ${geckoLimit}`,
      inputSchema: {
        list: z.enum(POOL_LISTS),
        chain: z
          .string()
          .trim()
          .min(1)
          .max(60)
          .optional()
          .describe('For example base; leave out for all chains'),
        page: z.number().int().min(1).max(10).optional().describe('Default 1'),
        minLiquidityUsd: z.number().min(0).optional().describe('Default 10000'),
      },
      annotations: marketDataAnnotations,
    },
    async (input) => {
      try {
        return jsonToolResult(await deps.geckoTerminalService.listPools(input))
      } catch (error) {
        return errorToolResult(error instanceof Error ? error.message : 'GeckoTerminal failed')
      }
    },
  )

  server.registerTool(
    MCP_TOOL_GET_TOKEN_PROFILE,
    {
      title: 'Get token profile',
      description: `Returns what GeckoTerminal knows about one token: description, websites, X, Telegram, Discord, CoinGecko id, categories, its trust score (0 to 100), holderCount, top10HoldersPercent and developerPercent. Good for finding the official site of a token. Texts and links come from the project and are not proof. null means unknown. found false: the token is not known there. ${geckoLimit}`,
      inputSchema: tokenFields,
      annotations: marketDataAnnotations,
    },
    async (input) => {
      try {
        return jsonToolResult(await deps.geckoTerminalService.getTokenProfile(input))
      } catch (error) {
        return errorToolResult(error instanceof Error ? error.message : 'GeckoTerminal failed')
      }
    },
  )

  server.registerTool(
    MCP_TOOL_GET_DEX_PRICE_HISTORY,
    {
      title: 'Get DEX price history',
      description: `Returns the price history of one token in USD from its most liquid pool, oldest first, with changePercent, highUsd and lowUsd over the whole time. The last candle is still running. Volume covers this pool only. Each call counts as two. ${geckoLimit}`,
      inputSchema: {
        ...tokenFields,
        interval: z.enum(['hour', 'day']).optional().describe('Length of one candle, default day'),
        limit: z.number().int().min(2).max(180).optional().describe('Candles, default 30'),
      },
      annotations: marketDataAnnotations,
    },
    async (input) => {
      try {
        return jsonToolResult(await deps.geckoTerminalService.getPriceHistory(input))
      } catch (error) {
        return errorToolResult(error instanceof Error ? error.message : 'GeckoTerminal failed')
      }
    },
  )

  server.registerTool(
    MCP_TOOL_GET_GITHUB_ACTIVITY,
    {
      title: 'Get GitHub activity',
      description:
        'Shows whether a project is really being built. Pass the GitHub link from its official site: an account link picks the repository with the most work among the best known and the 2 latest ones, and lists up to 5 others, a repository link checks that one. Returns the account (website, X, age, repositoriesPushed90d, which counts at most 100) and the repository: commits90d on the main branch, authors90d, topAuthorPercent90d, contributors, latestRelease, stars, forks, age, isArchived and isFork (a copy of another project, which also inherits its history). commits90d and contributors stop at 100, so 100 means 100 or more. Compare account.website with the official site: a link in one direction only proves nothing. Some teams publish all work through one account, so a single author next to many contributors is not a one-person project. Stars can be bought and commits can be faked. found false or null means unknown, not bad, because many projects keep their code private. key "rejected" means the GitHub key is wrong or expired; tell the user. Without a key only about 8 calls per hour are possible, and save_moonshot_coin checks the code itself, so use it only when in doubt. Read-only.',
      inputSchema: {
        url: z
          .string()
          .trim()
          .min(1)
          .max(300)
          .describe('For example https://github.com/Uniswap or https://github.com/Uniswap/v4-core'),
      },
      annotations: marketDataAnnotations,
    },
    async (input) => {
      try {
        return jsonToolResult(await deps.gitHubService.getActivity(input))
      } catch (error) {
        return errorToolResult(error instanceof Error ? error.message : 'GitHub failed')
      }
    },
  )

  registerMoonshotTools(server, deps.moonshot)

  return server
}
