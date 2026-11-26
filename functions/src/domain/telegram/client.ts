import { TelegramClient } from 'telegram'
import type { Entity } from 'telegram/define'
import { StringSession } from 'telegram/sessions'
import type { Dialog } from 'telegram/tl/custom/dialog'

import type { TelegramMessageHit } from './types'

export type TelegramClientAuth = {
  apiId: number
  apiHash: string
  session: string
}

export type TelegramChannelClient = {
  fetchChannelMessages: (input: {
    channel: string
    limit: number
  }) => Promise<TelegramMessageHit[]>
}

/** True when the ref is a numeric id or @username (not a display title). */
export function isDirectChannelRef(channel: string): boolean {
  const trimmed = channel.trim()
  if (trimmed.length === 0) return false
  if (/^-?\d+$/.test(trimmed)) return true
  if (trimmed.startsWith('@')) return true
  // bare username: no spaces, telegram username charset
  return /^[A-Za-z][A-Za-z0-9_]{3,31}$/.test(trimmed)
}

function parseDirectRef(channel: string): string | number {
  const trimmed = channel.trim()
  if (/^-?\d+$/.test(trimmed)) return Number(trimmed)
  return trimmed.replace(/^@/, '')
}

function normalizeTitle(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ')
}

/** Pick a dialog by title: exact match first, then unique substring match. */
export function matchDialogByTitle(dialogs: Dialog[], titleQuery: string): Dialog | null {
  const needle = normalizeTitle(titleQuery)
  if (needle.length === 0) return null

  const withTitle = dialogs.filter((dialog) => typeof dialog.title === 'string' && dialog.title.length > 0)
  const exact = withTitle.filter((dialog) => normalizeTitle(dialog.title!) === needle)
  if (exact.length === 1) return exact[0]!
  if (exact.length > 1) {
    throw new Error(
      `Multiple chats titled "${titleQuery}". Use @username or numeric -100… id instead.`,
    )
  }

  const partial = withTitle.filter((dialog) => normalizeTitle(dialog.title!).includes(needle))
  if (partial.length === 1) return partial[0]!
  if (partial.length > 1) {
    const titles = partial
      .map((dialog) => dialog.title)
      .filter((title): title is string => typeof title === 'string')
      .slice(0, 8)
      .join('; ')
    throw new Error(
      `Ambiguous chat title "${titleQuery}" matched: ${titles}. Use @username or numeric id.`,
    )
  }
  return null
}

function messageDateIso(dateSeconds: number): string {
  return new Date(dateSeconds * 1000).toISOString()
}

function entityTitle(peer: Entity, fallback: string): string {
  if ('title' in peer && typeof peer.title === 'string') return peer.title
  if ('username' in peer && typeof peer.username === 'string') return peer.username
  if ('firstName' in peer && typeof peer.firstName === 'string') {
    const last = 'lastName' in peer && typeof peer.lastName === 'string' ? ` ${peer.lastName}` : ''
    return `${peer.firstName}${last}`.trim()
  }
  return fallback
}

async function resolvePeer(
  client: TelegramClient,
  channel: string,
): Promise<{ peer: Entity; channelId: string; channelTitle: string }> {
  const trimmed = channel.trim()
  if (trimmed.length === 0) {
    throw new Error('channel is required')
  }

  if (isDirectChannelRef(trimmed)) {
    const ref = parseDirectRef(trimmed)
    const peer = await client.getEntity(ref)
    const channelId = 'id' in peer && peer.id !== undefined ? String(peer.id) : String(ref)
    return { peer, channelId, channelTitle: entityTitle(peer, String(ref)) }
  }

  // Display-title path: search joined dialogs (private channels have no public @username).
  const dialogs = await client.getDialogs({ limit: 200 })
  const matched = matchDialogByTitle([...dialogs], trimmed)
  if (matched?.entity == null) {
    throw new Error(
      `No joined chat titled "${trimmed}". Open it once in Telegram, or use @username / -100… id.`,
    )
  }

  const peer = matched.entity
  const channelId =
    matched.id !== undefined
      ? String(matched.id)
      : 'id' in peer && peer.id !== undefined
        ? String(peer.id)
        : trimmed
  const channelTitle =
    typeof matched.title === 'string' && matched.title.length > 0
      ? matched.title
      : entityTitle(peer, trimmed)

  return { peer, channelId, channelTitle }
}

export function createTelegramUserClient(auth: TelegramClientAuth): TelegramChannelClient {
  if (!Number.isFinite(auth.apiId) || auth.apiId <= 0) {
    throw new Error('TELEGRAM_API_ID is required')
  }
  if (auth.apiHash.trim().length === 0) {
    throw new Error('TELEGRAM_API_HASH is required')
  }
  if (auth.session.trim().length === 0) {
    throw new Error('TELEGRAM_SESSION is required')
  }

  return {
    async fetchChannelMessages({ channel, limit }) {
      const client = new TelegramClient(new StringSession(auth.session), auth.apiId, auth.apiHash, {
        connectionRetries: 3,
        useWSS: true,
      })

      try {
        await client.connect()
        const authorized = await client.isUserAuthorized()
        if (!authorized) {
          throw new Error(
            'Telegram session is not authorized. Re-run functions/scripts/telegram-login.mjs',
          )
        }

        const { peer, channelId, channelTitle } = await resolvePeer(client, channel)
        const messages = await client.getMessages(peer, { limit })
        const hits: TelegramMessageHit[] = []

        for (const message of messages) {
          if (message == null || typeof message.id !== 'number') continue
          const text = typeof message.message === 'string' ? message.message.trim() : ''
          if (text.length === 0) continue
          const dateSeconds = typeof message.date === 'number' ? message.date : 0
          hits.push({
            channelId,
            channelTitle,
            messageId: message.id,
            text,
            date: messageDateIso(dateSeconds),
          })
        }

        return hits
      } finally {
        if (client.connected) {
          await client.disconnect()
        }
      }
    },
  }
}
