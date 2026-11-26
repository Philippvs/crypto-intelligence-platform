import { DEFAULT_TELEGRAM_FETCH_LIMIT, MAX_TELEGRAM_FETCH_LIMIT } from '../../config'
import type { TelegramChannelClient } from './client'
import { telegramMessageDocId, type TelegramMessageRepository } from './repository'
import type { TelegramMessageRecord } from './types'

export type FetchTelegramMessagesInput = {
  channel: string
  limit?: number
}

export type ListTelegramMessagesInput = {
  channelId: string
  limit?: number
}

export type TelegramService = {
  fetchAndStoreChannelMessages: (
    input: FetchTelegramMessagesInput,
  ) => Promise<{ messages: TelegramMessageRecord[]; stored: number }>
  listStoredChannelMessages: (
    input: ListTelegramMessagesInput,
  ) => Promise<{ messages: TelegramMessageRecord[] }>
}

function capLimit(limit: number | undefined): number {
  return Math.min(Math.max(limit ?? DEFAULT_TELEGRAM_FETCH_LIMIT, 1), MAX_TELEGRAM_FETCH_LIMIT)
}

export function createTelegramService(deps: {
  client: TelegramChannelClient
  repository: TelegramMessageRepository
  now?: () => Date
}): TelegramService {
  const now = deps.now ?? (() => new Date())

  return {
    async fetchAndStoreChannelMessages(input) {
      const channel = input.channel.trim()
      if (channel.length === 0) {
        throw new Error('channel is required')
      }

      const limit = capLimit(input.limit)
      const hits = await deps.client.fetchChannelMessages({ channel, limit })
      const fetchedAt = now().toISOString()
      const records: TelegramMessageRecord[] = hits.map((hit) => ({
        ...hit,
        id: telegramMessageDocId(hit.channelId, hit.messageId),
        channelQuery: channel,
        fetchedAt,
        updatedAt: fetchedAt,
      }))

      const stored = await deps.repository.upsertMany(records)
      return { messages: stored, stored: stored.length }
    },

    async listStoredChannelMessages(input) {
      const channelId = input.channelId.trim()
      if (channelId.length === 0) {
        throw new Error('channelId is required')
      }
      const limit = capLimit(input.limit)
      const messages = await deps.repository.listByChannel({ channelId, limit })
      return { messages }
    },
  }
}
