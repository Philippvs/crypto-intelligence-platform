import type { z } from 'zod'

import { normalizeChain, normalizeContractAddress } from './chains'
import type { MoonshotContext } from './context'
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
  ResearchedFact,
  StoredNote,
  StoredScore,
} from './model'
import { scoreOf } from './score'

/** Enough for about two weeks of daily searches. */
const REMEMBERED_SEARCHES = 14

function notFound(coinId: string): MoonshotError {
  return new MoonshotError('NOT_FOUND', `No coin has the id "${coinId}".`)
}

/** Calculates the score and remembers it together with the price of that day. */
function withScore(
  coin: Omit<MoonshotCoin, 'score'>,
  now: Date,
): { coin: MoonshotCoin; score: StoredScore } {
  const score = scoreOf(coin.figures, coin.facts)
  const savedAt = now.toISOString()
  return {
    coin: { ...coin, score },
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

/** Short form for an agent that has to know what is already there. */
export async function listCoinsForGrok(ctx: MoonshotContext): Promise<object> {
  const [coins, searches] = await Promise.all([
    ctx.store.listCoins(),
    ctx.store.listSearches(REMEMBERED_SEARCHES),
  ])
  return {
    now: ctx.now().toISOString(),
    coins: coins
      .sort((a, b) => a.reviewedAt.localeCompare(b.reviewedAt))
      .map(({ id, name, symbol, chain, contractAddress, mark, score, reviewedAt, links }) => ({
        id,
        name,
        symbol,
        chain,
        contractAddress,
        website: links.website ?? links.x,
        mark,
        score: score.total,
        dataPercent: score.dataPercent,
        exclusions: score.exclusions,
        isCapped: score.isCapped,
        reviewedAt,
      })),
    lastSearches: searches,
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
  const chain = normalizeChain(input.chain)
  const { address: contractAddress } = normalizeContractAddress(chain, input.contractAddress)
  const links = normalizeLinks(input.links)
  const projectKeys = projectKeysOf(links)
  const sources = input.sources.map(({ title, url }) => ({ title, url: normalizeUrl(url) }))
  const facts = normalizeFacts(input.facts)
  const id = coinIdOf(chain, contractAddress)

  const known = await ctx.store.getCoin(id)
  if (known?.mark === 'HIDDEN') throw hiddenByUser(known.name)
  const { figures, names } = await loadFigures(
    ctx.sources,
    { chain, contractAddress, github: links.github, projectKeys },
    known?.figures ?? null,
    ctx.now(),
  )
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
  const finishedAt = ctx.now().toISOString()
  const search: MoonshotSearch = {
    // The same report on the same day is a repeated call, not a second search.
    id: contentId('search', { ...input, day: finishedAt.slice(0, 10) }),
    finishedAt,
    ...input,
    rejected: input.rejected.map(({ url, ...rest }) => ({
      ...rest,
      ...(url === undefined ? {} : { url: normalizeUrl(url) }),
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
export async function refreshAllCoins(
  ctx: MoonshotContext,
  pauseMs = 0,
): Promise<{ refreshed: number; failed: number }> {
  const coins = (await ctx.store.listCoins()).filter((coin) => coin.mark !== 'HIDDEN')
  let failed = 0
  for (const [index, coin] of coins.entries()) {
    if (index > 0 && pauseMs > 0) await new Promise((resolve) => setTimeout(resolve, pauseMs))
    try {
      await refreshCoin(ctx, coin.id)
    } catch (error) {
      failed += 1
      console.error(
        `[moonshot] refresh of ${coin.id} failed`,
        error instanceof Error ? error.message : 'unknown',
      )
    }
  }
  return { refreshed: coins.length - failed, failed }
}
