import type { z } from 'zod'

import { normalizeChain, normalizeContractAddress } from './chains'
import type { MoonshotContext } from './context'
import { findWarnings } from './dataCheck'
import { MoonshotError } from './errors'
import { loadFigures } from './figures'
import { coinIdOf, contentId, identityKeyOfUrl, normalizeUrl } from './identity'
import type { finishSearchSchema, saveCoinSchema } from './inputs'
import type {
  CoinFacts,
  CoinLinks,
  CoinMark,
  MoonshotCoin,
  MoonshotSearch,
  NoteAuthor,
  OpenCandidate,
  RejectCode,
  RejectedCandidate,
  ResearchedFact,
  StoredNote,
  StoredScore,
  TokenAddress,
} from './model'
import { scoreOf } from './score'
import { hasPositiveSign, isReviewDue, stageOf } from './stage'

/** Enough for about two weeks of daily searches. */
const REMEMBERED_SEARCHES = 14
/** Rejections last longer than reports, and there can be several searches per day. */
const SEARCHES_WITH_REJECTIONS = 90
const MAX_LISTED_REJECTIONS = 300
const DAY_MS = 24 * 60 * 60 * 1000
/** After that nobody will miss a candidate that no search picked up again. */
const OPEN_CANDIDATE_DAYS = 14
/** Null: these facts never change. */
const RECHECK_DAYS: Readonly<Record<RejectCode, number | null>> = {
  CONFIRMED_SCAM: null,
  COPY_OR_WRAPPED: null,
  NOT_TRADABLE: 14,
  NO_PRODUCT: 30,
  TOO_LARGE: 30,
  USAGE_COLLAPSED: 30,
}

function notFound(coinId: string): MoonshotError {
  return new MoonshotError('NOT_FOUND', `No coin has the id "${coinId}".`)
}

/** Calculates score and stage, and remembers the score together with the price of that day. */
function withScore(
  coin: Omit<MoonshotCoin, 'score'>,
  now: Date,
): { coin: MoonshotCoin; score: StoredScore } {
  const score = scoreOf(coin.figures, coin.facts)
  const savedAt = now.toISOString()
  return {
    coin: { ...coin, score, ...stageOf({ ...coin, score }) },
    score: {
      id: `${coin.id}_${savedAt.slice(0, 10)}`,
      coinId: coin.id,
      savedAt,
      priceUsd: coin.figures.market.priceUsd,
      marketCapUsd: coin.figures.market.marketCapUsd,
      score,
    },
  }
}

function normalizeFacts(facts: CoinFacts): CoinFacts {
  const normalize = (fact: ResearchedFact | null): ResearchedFact | null =>
    fact === null ? null : { value: fact.value, source: normalizeUrl(fact.source) }
  return {
    fees30dUsd: normalize(facts.fees30dUsd),
    revenue30dUsd: normalize(facts.revenue30dUsd),
    activeUsers30d: normalize(facts.activeUsers30d),
    maxSupply: normalize(facts.maxSupply ?? null),
  }
}

function normalizeLinks(links: CoinLinks): CoinLinks {
  const normalized: CoinLinks = {}
  for (const key of ['website', 'x', 'github', 'docs'] as const) {
    const link = links[key]
    if (link !== undefined) normalized[key] = normalizeUrl(link)
  }
  return normalized
}

function projectKeysOf(links: CoinLinks): string[] {
  const urls = [links.website, links.x].filter((url): url is string => url !== undefined)
  if (urls.length === 0) {
    throw new MoonshotError('VALIDATION', 'links needs a website or an X account')
  }
  return [...new Set(urls.map(identityKeyOfUrl))]
}

function hiddenByUser(name: string): MoonshotError {
  return new MoonshotError(
    'FORBIDDEN',
    `The user hid ${name}. Do not save it again, not under another address either.`,
  )
}

function withoutNote(coin: MoonshotCoin): Omit<MoonshotCoin, 'note'> {
  const copy: Omit<MoonshotCoin, 'note'> & { note?: unknown } = { ...coin }
  delete copy.note
  return copy
}

function normalizeToken({ chain: rawChain, contractAddress }: TokenAddress): TokenAddress {
  const chain = normalizeChain(rawChain)
  return { chain, contractAddress: normalizeContractAddress(chain, contractAddress).address }
}

/** Tokens that need no new check today, newest rejection first, each token once. */
function activeRejections(searches: readonly MoonshotSearch[], now: Date): object[] {
  const seen = new Set<string>()
  return searches
    .flatMap(({ rejected }) => rejected)
    .flatMap((entry) => {
      // Old entries name no address, so nobody can tell which token was meant.
      if (!('tokens' in entry)) return []
      const { code, recheckAt, tokens } = entry
      return tokens.flatMap(({ name, chain, contractAddress }) => {
        const key = `${chain}|${contractAddress}`
        if (seen.has(key)) return []
        seen.add(key)
        const isOver = recheckAt !== null && Date.parse(recheckAt) <= now.getTime()
        return isOver ? [] : [{ name, chain, contractAddress, code, recheckAt }]
      })
    })
    .slice(0, MAX_LISTED_REJECTIONS)
}

/** What the last searches left without a decision. The newest word about a token counts. */
function openCandidatesOf(
  searches: readonly MoonshotSearch[],
  coins: readonly MoonshotCoin[],
  now: Date,
): OpenCandidate[] {
  const keyOf = ({ chain, contractAddress }: TokenAddress) => `${chain}|${contractAddress}`
  const decided = new Set(
    coins.flatMap((coin) => [coin, ...(coin.otherAddresses ?? [])]).map(keyOf),
  )
  const open: OpenCandidate[] = []
  for (const { finishedAt, rejected, openCandidates = [] } of searches) {
    if (now.getTime() - Date.parse(finishedAt) >= OPEN_CANDIDATE_DAYS * DAY_MS) continue
    for (const token of rejected.flatMap((entry) => ('tokens' in entry ? entry.tokens : []))) {
      decided.add(keyOf(token))
    }
    for (const candidate of openCandidates) {
      if (decided.has(keyOf(candidate))) continue
      decided.add(keyOf(candidate))
      open.push(candidate)
    }
  }
  return open
}

/** Short form for an agent that has to know what is already there. */
export async function listCoinsForGrok(ctx: MoonshotContext): Promise<object> {
  const [coins, searches, dataCheck] = await Promise.all([
    ctx.store.listCoins(),
    ctx.store.listSearches(SEARCHES_WITH_REJECTIONS),
    ctx.store.getDataCheck(),
  ])
  const now = ctx.now()
  return {
    now: now.toISOString(),
    coins: coins
      .sort((a, b) => a.reviewedAt.localeCompare(b.reviewedAt))
      .map((coin) => ({
        id: coin.id,
        name: coin.name,
        symbol: coin.symbol,
        chain: coin.chain,
        contractAddress: coin.contractAddress,
        website: coin.links.website ?? coin.links.x,
        mark: coin.mark,
        stage: coin.stage ?? 'WATCHLIST',
        openPoints: coin.openPoints ?? [],
        isDue: coin.mark !== 'HIDDEN' && isReviewDue(coin, now),
        score: coin.score.total,
        dataPercent: coin.score.dataPercent,
        exclusions: coin.score.exclusions,
        isCapped: coin.score.isCapped,
        reviewedAt: coin.reviewedAt,
      })),
    dataWarnings: (dataCheck?.warnings ?? []).flatMap(({ coinId, detail }) =>
      coinId === null ? [] : [{ coinId, detail }],
    ),
    openCandidates: openCandidatesOf(searches, coins, now),
    rejectedTokens: activeRejections(searches, now),
    lastSearches: searches
      .slice(0, REMEMBERED_SEARCHES)
      .map(({ finishedAt, summary, sourcesFailed }) => ({ finishedAt, summary, sourcesFailed })),
  }
}

export async function getCoin(ctx: MoonshotContext, coinId: string): Promise<MoonshotCoin> {
  const coin = await ctx.store.getCoin(coinId)
  if (coin === null) throw notFound(coinId)
  return coin
}

/** For Grok: the note belongs to the user and ChatGPT. */
export async function getCoinWithoutNote(
  ctx: MoonshotContext,
  coinId: string,
): Promise<Omit<MoonshotCoin, 'note'>> {
  return withoutNote(await getCoin(ctx, coinId))
}

/** Adds a coin or replaces its research. Mark and note of the user always stay. */
export async function saveCoin(
  ctx: MoonshotContext,
  input: z.output<typeof saveCoinSchema>,
): Promise<{ created: boolean; coin: Omit<MoonshotCoin, 'note'> }> {
  const { chain, contractAddress } = normalizeToken(input)
  const otherAddresses = input.otherAddresses
    .map(normalizeToken)
    .filter((other) => other.chain !== chain || other.contractAddress !== contractAddress)
  const holderLabels = input.holderLabels.map((label) => ({
    ...label,
    source: normalizeUrl(label.source),
  }))
  const productUrl = input.productUrl === null ? null : normalizeUrl(input.productUrl)
  const links = normalizeLinks(input.links)
  const projectKeys = projectKeysOf(links)
  const sources = input.sources.map(({ title, url }) => ({ title, url: normalizeUrl(url) }))
  const facts = normalizeFacts(input.facts)
  const id = coinIdOf(chain, contractAddress)

  const known = await ctx.store.getCoin(id)
  if (known?.mark === 'HIDDEN') throw hiddenByUser(known.name)
  const { figures, names } = await loadFigures(
    ctx.sources,
    {
      chain,
      contractAddress,
      github: links.github,
      projectKeys,
      otherAddresses,
      holderLabels,
    },
    known?.figures ?? null,
    ctx.now(),
  )
  if (known === null && !hasPositiveSign({ figures, facts, productUrl })) {
    throw new MoonshotError(
      'VALIDATION',
      `There is no positive sign yet: no productUrl, no usage and no code changes. ${figures.problems.join(' ')} Look for one of them. Reject the coin as NO_PRODUCT only if you can prove that there is no product.`,
    )
  }
  const now = ctx.now().toISOString()

  return ctx.store.changeCoin(id, projectKeys, (current, sameProject) => {
    if (current?.mark === 'HIDDEN') throw hiddenByUser(current.name)
    const other = sameProject.at(0)
    if (other !== undefined) {
      if (other.mark === 'HIDDEN') throw hiddenByUser(other.name)
      throw new MoonshotError(
        'CONFLICT',
        `${other.name} (${other.id}) already uses this website or X account. Update that coin on ${other.chain} instead, or correct the links.`,
      )
    }
    const unrated: Omit<MoonshotCoin, 'score'> = {
      id,
      chain,
      contractAddress,
      name: names?.name ?? current?.name ?? 'Unknown',
      symbol: names?.symbol ?? current?.symbol ?? '?',
      projectKeys,
      description: input.description,
      thesis: input.thesis,
      mainRisk: input.mainRisk,
      links,
      sources,
      facts,
      productUrl,
      otherAddresses,
      holderLabels,
      figures,
      mark: current?.mark ?? 'NONE',
      note: current?.note ?? null,
      foundAt: current?.foundAt ?? now,
      reviewedAt: now,
    }
    const { coin, score } = withScore(unrated, ctx.now())
    return { coin, score, result: { created: current === null, coin: withoutNote(coin) } }
  })
}

export async function finishSearch(
  ctx: MoonshotContext,
  input: z.output<typeof finishSearchSchema>,
): Promise<{ search: MoonshotSearch }> {
  const now = ctx.now()
  const finishedAt = now.toISOString()
  const search: MoonshotSearch = {
    // The same report on the same day is a repeated call, not a second search.
    id: contentId('search', { ...input, day: finishedAt.slice(0, 10) }),
    finishedAt,
    ...input,
    rejected: input.rejected.map(({ code, reason, url, tokens }): RejectedCandidate => {
      const days = RECHECK_DAYS[code]
      return {
        code,
        reason,
        url: normalizeUrl(url),
        tokens: tokens.map(({ name, ...token }) => ({ name, ...normalizeToken(token) })),
        recheckAt: days === null ? null : new Date(now.getTime() + days * DAY_MS).toISOString(),
      }
    }),
    openCandidates: input.openCandidates.map(({ name, reason, ...token }) => ({
      name,
      reason,
      ...normalizeToken(token),
    })),
  }
  await ctx.store.saveSearch(search)
  return { search }
}

export function markCoin(
  ctx: MoonshotContext,
  input: { coinId: string; mark: CoinMark },
): Promise<MoonshotCoin> {
  return ctx.store.changeCoin(input.coinId, [], (current) => {
    if (current === null) throw notFound(input.coinId)
    const coin = { ...current, mark: input.mark }
    return { coin, result: coin }
  })
}

/** Fails when somebody else saved a version in the meantime, so no text is lost. */
export function saveNote(
  ctx: MoonshotContext,
  author: NoteAuthor,
  input: { coinId: string; text: string; baseVersion: number },
): Promise<MoonshotCoin> {
  return ctx.store.changeCoin(input.coinId, [], (current) => {
    if (current === null) throw notFound(input.coinId)
    if ((current.note?.text ?? '') === input.text) return { result: current }
    const currentVersion = current.note?.version ?? 0
    if (currentVersion !== input.baseVersion) {
      throw new MoonshotError(
        'CONFLICT',
        `The note was changed in the meantime (version ${currentVersion}). Load the coin again and add your changes to that version.`,
      )
    }
    const note = {
      version: currentVersion + 1,
      text: input.text,
      author,
      savedAt: ctx.now().toISOString(),
    }
    const coin = { ...current, note }
    return {
      coin,
      note: { ...note, id: `${current.id}_${note.version}`, coinId: current.id },
      result: coin,
    }
  })
}

export async function getCoinWithNotes(
  ctx: MoonshotContext,
  coinId: string,
): Promise<{ coin: MoonshotCoin; olderNotes: StoredNote[] }> {
  const [coin, notes] = await Promise.all([getCoin(ctx, coinId), ctx.store.listNotes(coinId)])
  return { coin, olderNotes: notes.filter((note) => note.version !== coin.note?.version) }
}

export async function refreshCoin(ctx: MoonshotContext, coinId: string): Promise<MoonshotCoin> {
  const known = await getCoin(ctx, coinId)
  const { figures } = await loadFigures(
    ctx.sources,
    { ...known, github: known.links.github },
    known.figures,
    ctx.now(),
  )
  return ctx.store.changeCoin(coinId, [], (current) => {
    if (current === null) throw notFound(coinId)
    const { coin, score } = withScore({ ...current, figures }, ctx.now())
    return { coin, score, result: coin }
  })
}

/**
 * One coin that fails must not stop the others. `pauseMs` between two coins keeps the refresh
 * within the limit of GeckoTerminal.
 */
/** A failure here must not look like a failed refresh. */
async function checkData(
  ctx: MoonshotContext,
  result: Pick<Parameters<typeof findWarnings>[0], 'before' | 'after' | 'failedIds' | 'startedAt'>,
): Promise<void> {
  try {
    const [feeTotals, previous] = await Promise.all([
      ctx.sources.defiLlama.listFeeTotals().catch(() => null),
      ctx.store.getDataCheck(),
    ])
    const now = ctx.now()
    const warnings = findWarnings({ ...result, feeTotals, previous, now })
    await ctx.store.saveDataCheck({
      checkedAt: now.toISOString(),
      coins: result.after.length,
      warnings,
    })
    for (const { code, coinName, detail } of warnings) {
      console.warn(`[moonshot] ${code} ${coinName ?? ''}: ${detail}`)
    }
  } catch (error) {
    console.error(
      '[moonshot] the check of the data failed',
      error instanceof Error ? error.message : 'unknown',
    )
  }
}

export async function refreshAllCoins(
  ctx: MoonshotContext,
  pauseMs = 0,
): Promise<{ refreshed: number; failed: number }> {
  const coins = (await ctx.store.listCoins()).filter((coin) => coin.mark !== 'HIDDEN')
  const startedAt = ctx.now()
  const after: MoonshotCoin[] = []
  const failedIds: string[] = []
  for (const [index, coin] of coins.entries()) {
    if (index > 0 && pauseMs > 0) await new Promise((resolve) => setTimeout(resolve, pauseMs))
    try {
      after.push(await refreshCoin(ctx, coin.id))
    } catch (error) {
      failedIds.push(coin.id)
      console.error(
        `[moonshot] refresh of ${coin.id} failed`,
        error instanceof Error ? error.message : 'unknown',
      )
    }
  }
  await checkData(ctx, { before: coins, after, failedIds, startedAt })
  return { refreshed: after.length, failed: failedIds.length }
}
