import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { z } from 'zod'

import {
  finishSearch,
  getCoinWithoutNote,
  listCoinsForGrok,
  saveCoin,
} from '../domain/moonshot/coins'
import type { MoonshotContext } from '../domain/moonshot/context'
import { MoonshotError } from '../domain/moonshot/errors'
import * as inputs from '../domain/moonshot/inputs'
import { MOONSHOT_TOOLS as TOOL } from './constants'
import { errorToolResult, jsonToolResult } from './toolResult'

type ToolSpec<Schema extends z.ZodObject> = {
  title: string
  description: string
  schema: Schema
  /** Write tools confirm with `persisted: true`; nothing else means "saved". */
  writes: boolean
  run: (input: z.output<Schema>) => Promise<object>
}

export function toErrorResult(name: string, writes: boolean, error: unknown) {
  if (error instanceof MoonshotError) {
    return errorToolResult(`[${error.code}] ${error.message}${writes ? ' Nothing was saved.' : ''}`)
  }
  console.error(`[mcp] ${name} failed`, error instanceof Error ? error.message : 'unknown')
  return errorToolResult(
    writes
      ? '[INTERNAL] The server failed. Do not assume that the data was saved. Repeat exactly the same call: repeating is safe.'
      : '[INTERNAL] The server failed. Try again.',
  )
}

/** Thin adapter: schemas and rules live in the domain, this file only explains and forwards. */
export function registerMoonshotTools(server: McpServer, ctx: MoonshotContext): void {
  const register = <Schema extends z.ZodObject>(name: string, spec: ToolSpec<Schema>): void => {
    server.registerTool<z.ZodObject, z.ZodObject>(
      name,
      {
        title: spec.title,
        description: spec.description,
        inputSchema: spec.schema,
        annotations: {
          readOnlyHint: !spec.writes,
          destructiveHint: false,
          idempotentHint: true,
          openWorldHint: spec.writes,
        },
      },
      async (input) => {
        try {
          // The SDK validates with spec.schema before it calls the handler.
          const result = await spec.run(input as z.output<Schema>)
          return jsonToolResult(spec.writes ? { persisted: true, ...result } : result)
        } catch (error) {
          return toErrorResult(name, spec.writes, error)
        }
      },
    )
  }

  register(TOOL.listCoins, {
    title: 'List Moonshot coins',
    description:
      'Call this first in every search, with the segment of your search: small caps and mid caps have separate lists, reports and candidates. Returns the coins of this segment, longest unreviewed first, coinsOfOtherSegments (another search keeps them up to date, so skip them), the reports of the last 14 searches of this segment, and rejectedTokens: tokens by chain and contractAddress that need no new check until recheckAt (null: never). openCandidates are tokens that earlier searches left without a decision: check them first. dataWarnings names coins whose figures contradict a source: check them again too. stage VALIDATED means checked well enough; WATCHLIST means strong usage, but openPoints names what is missing, contradicts itself or speaks against it. isDue true: check this coin again today. mark HIDDEN: the user does not want this coin, never save it again. mark FAVORITE: the user follows it, so check it for news first.',
    schema: inputs.listCoinsSchema,
    writes: false,
    run: (input) => listCoinsForGrok(ctx, input),
  })

  register(TOOL.getCoin, {
    title: 'Get a Moonshot coin',
    description:
      'Returns the stored research, score and figures of one coin. Read it before you update a coin, because save_moonshot_coin replaces the whole research.',
    schema: inputs.coinIdSchema,
    writes: false,
    run: async ({ coinId }) => ({ coin: await getCoinWithoutNote(ctx, coinId) }),
  })

  register(TOOL.saveCoin, {
    title: 'Save a Moonshot coin',
    description:
      'Adds a coin, or replaces the research of a coin with the same chain and contractAddress. The user sees it at once; no approval is needed. segment is the group of your search: the market cap of a new coin must fit it, and a coin of another segment is refused. The server moves a listed coin to the other segment when its market cap changes clearly. The server loads market, security, usage, trading and GitHub figures itself and calculates the score with a fixed formula, so you cannot send points. The list is only for the best few coins, so the server refuses a new coin that is too weak: excluded from the score, no or little usage, fees down by more than half, a few unknown holders with more than 80 percent, or nothing for token holders although users pay fees. It also decides the stage: VALIDATED needs at least 60 points and no openPoints. Check the answer: score.exclusions means that the coin gets no score (CRITICAL_SECURITY, LOW_LIQUIDITY below 50,000 USD for small caps and 500,000 USD for mid caps, HIGH_SELL_TAX above 10 percent), score.isCapped means at most 50 points for the reasons in score.capReasons, score.dataPercent says how much could be checked, figures.problems what could not be loaded or contradicts itself, and figures.security.unexplainedHolders which large holders have no holderLabels yet. Errors: VALIDATION if the token has no DEX pool, or a new coin is too weak (the message names why) or has a market cap outside of the segment, CONFLICT if the project is listed under another token or belongs to another segment, FORBIDDEN if the user hid the coin.',
    schema: inputs.saveCoinSchema,
    writes: true,
    run: (input) => saveCoin(ctx, input),
  })

  register(TOOL.finishSearch, {
    title: 'Finish a Moonshot search',
    description:
      'Call this once at the end of every search, also when you found nothing. Send the segment of your search. Stores a short report for the user and the rejected tokens, so that you do not check them again too early, and openCandidates, which the next search gets back. Each rejection needs a code and a page that proves it. Use TOO_WEAK only for a coin that save_moonshot_coin refused as too weak, or whose income comes mostly from trading its own token. If a source failed or a fact is still missing, use openCandidates instead.',
    schema: inputs.finishSearchSchema,
    writes: true,
    run: (input) => finishSearch(ctx, input),
  })
}
