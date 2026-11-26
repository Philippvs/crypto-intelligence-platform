import assert from 'node:assert/strict'
import test from 'node:test'

import { createYoutubeService } from './lib/domain/youtube/service.js'

test('fetchAndStoreAnalystVideos maps hits and upserts records', async () => {
  const upserted = []
  const service = createYoutubeService({
    now: () => new Date('2026-11-22T21:00:00.000Z'),
    client: {
      async searchChannelVideos({ query, limit }) {
        assert.equal(query, 'XRP')
        assert.equal(limit, 2)
        return [
          {
            videoId: 'vid1',
            title: 'XRP update',
            description: 'desc',
            publishedAt: '2026-11-20T00:00:00Z',
            channelId: 'UCngIhBkikUe6e7tZTjpKK7Q',
            channelTitle: 'More Crypto',
          },
        ]
      },
    },
    repository: {
      async upsertMany(videos) {
        upserted.push(...videos)
        return videos
      },
    },
  })

  const result = await service.fetchAndStoreAnalystVideos({ query: 'XRP', limit: 2 })
  assert.equal(result.stored, 1)
  assert.equal(result.videos[0].videoId, 'vid1')
  assert.equal(result.videos[0].query, 'XRP')
  assert.equal(upserted.length, 1)
})

test('fetchAndStoreAnalystVideos rejects empty query', async () => {
  const service = createYoutubeService({
    client: {
      async searchChannelVideos() {
        return []
      },
    },
    repository: {
      async upsertMany(videos) {
        return videos
      },
    },
  })
  await assert.rejects(() => service.fetchAndStoreAnalystVideos({ query: '  ' }))
})
