import type { z } from 'zod'

import { normalizeChain, normalizeContractAddress } from './chains'
import type { MoonshotContext } from './context'
import { MoonshotError } from './errors'
import { loadFigures } from './figures'
import { coinIdOf, contentId, identityKeyOfUrl, normalizeUrl } from './identity'
import type { finishSearchSchema, saveCoinSchema } from './inputs'
import {
  SCORE_PARTS,
  type CoinLinks,
  type CoinMark,
  type CoinScore,
  type MoonshotCoin,
  type MoonshotSearch,
  type NoteAuthor,
  type StoredNote,
} from './model'

/** Enough for about two weeks of daily searches. */
const REMEMBERED_SEARCHES = 14
const PARALLEL_REFRESHES = 3

function notFound(coinId: string): MoonshotError {
  return new MoonshotError('NOT_FOUND', `No coin has the id "${coinId}".`)
}

function scoreOf(parts: CoinScore['parts']): CoinScore {
  return {
    parts,
    total: SCORE_PARTS.reduce((sum, part) => sum + (parts[part].points ?? 0), 0),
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
  const id = coinIdOf(chain, contractAddress)

  const known = await ctx.store.getCoin(id)
  if (known?.mark === 'HIDDEN') throw hiddenByUser(known.name)
  const { figures, names } = await loadFigures(
    ctx.sources,
    { chain, contractAddress },
    known?.figures ?? null,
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
    const coin: MoonshotCoin = {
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
      score: scoreOf(input.score),
      figures,
      mark: current?.mark ?? 'NONE',
      note: current?.note ?? null,
      foundAt: current?.foundAt ?? now,
      reviewedAt: now,
    }
    return { coin, result: { created: current === null, coin: withoutNote(coin) } }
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
  const { figures } = await loadFigures(ctx.sources, known, known.figures)
  return ctx.store.changeCoin(coinId, [], (current) => {
    if (current === null) throw notFound(coinId)
    const coin = { ...current, figures }
    return { coin, result: coin }
  })
}

/** One coin that fails must not stop the others. */
export async function refreshAllCoins(
  ctx: MoonshotContext,
): Promise<{ refreshed: number; failed: number }> {
  const waiting = (await ctx.store.listCoins()).filter((coin) => coin.mark !== 'HIDDEN')
  const total = waiting.length
  let failed = 0
  const worker = async (): Promise<void> => {
    for (let coin = waiting.pop(); coin !== undefined; coin = waiting.pop()) {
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
  }
  await Promise.all(Array.from({ length: PARALLEL_REFRESHES }, worker))
  return { refreshed: total - failed, failed }
}
