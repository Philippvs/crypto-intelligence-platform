import assert from 'node:assert/strict'
import test from 'node:test'

import { isDirectChannelRef, matchDialogByTitle } from './lib/domain/telegram/client.js'
import { createTelegramService } from './lib/domain/telegram/service.js'
import { telegramMessageDocId } from './lib/domain/telegram/repository.js'

test('isDirectChannelRef accepts id and username, rejects titles', () => {
  assert.equal(isDirectChannelRef('-100123'), true)
  assert.equal(isDirectChannelRef('@mysignals'), true)
  assert.equal(isDirectChannelRef('mysignals'), true)
  assert.equal(isDirectChannelRef('Signals Channel MCO'), false)
})

test('matchDialogByTitle finds exact and unique partial titles', () => {
  const dialogs = [
    { title: 'Other', entity: { id: 1 } },
    { title: 'Signals Channel MCO', entity: { id: 2 } },
  ]
  assert.equal(matchDialogByTitle(dialogs, 'Signals Channel MCO')?.title, 'Signals Channel MCO')
  assert.equal(matchDialogByTitle(dialogs, 'signals channel')?.entity.id, 2)
  assert.equal(matchDialogByTitle(dialogs, 'missing'), null)
})

test('fetchAndStoreChannelMessages maps hits and upserts records', async () => {
  const upserted = []
  const service = createTelegramService({
    now: () => new Date('2026-11-23T20:00:00.000Z'),
    client: {
      async fetchChannelMessages({ channel, limit }) {
        assert.equal(channel, '@signals')
        assert.equal(limit, 10)
        return [
          {
            channelId: '12345',
            channelTitle: 'Signals',
            messageId: 99,
            text: 'BTC long 90k',
            date: '2026-11-23T19:00:00.000Z',
          },
        ]
      },
    },
    repository: {
      async upsertMany(messages) {
        upserted.push(...messages)
        return messages
      },
      async listByChannel() {
        return []
      },
    },
  })

  const result = await service.fetchAndStoreChannelMessages({ channel: '@signals', limit: 10 })
  assert.equal(result.stored, 1)
  assert.equal(result.messages[0].id, telegramMessageDocId('12345', 99))
  assert.equal(result.messages[0].channelQuery, '@signals')
  assert.equal(result.messages[0].text, 'BTC long 90k')
  assert.equal(upserted.length, 1)
})

test('fetchAndStoreChannelMessages rejects empty channel', async () => {
  const service = createTelegramService({
    client: {
      async fetchChannelMessages() {
        return []
      },
    },
    repository: {
      async upsertMany(messages) {
        return messages
      },
      async listByChannel() {
        return []
      },
    },
  })
  await assert.rejects(() => service.fetchAndStoreChannelMessages({ channel: '  ' }))
})

test('listStoredChannelMessages returns repository rows', async () => {
  const service = createTelegramService({
    client: {
      async fetchChannelMessages() {
        return []
      },
    },
    repository: {
      async upsertMany(messages) {
        return messages
      },
      async listByChannel({ channelId, limit }) {
        assert.equal(channelId, '12345')
        assert.equal(limit, 5)
        return [
          {
            id: '12345_1',
            channelId: '12345',
            channelTitle: 'Signals',
            messageId: 1,
            text: 'hello',
            date: '2026-11-23T18:00:00.000Z',
            channelQuery: '@signals',
            fetchedAt: '2026-11-23T20:00:00.000Z',
            updatedAt: '2026-11-23T20:00:00.000Z',
          },
        ]
      },
    },
  })

  const listed = await service.listStoredChannelMessages({ channelId: '12345', limit: 5 })
  assert.equal(listed.messages.length, 1)
  assert.equal(listed.messages[0].text, 'hello')
})
