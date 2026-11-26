import { DEFAULT_VIDEO_FETCH_LIMIT, MAX_VIDEO_FETCH_LIMIT } from '../../config'
import type { YoutubeClient } from './client'
import type { YoutubeVideoRepository } from './repository'
import type { YoutubeVideoRecord } from './types'

export type FetchAnalystVideosInput = {
  query: string
  limit?: number
}

export type YoutubeService = {
  fetchAndStoreAnalystVideos: (
    input: FetchAnalystVideosInput,
  ) => Promise<{ videos: YoutubeVideoRecord[]; stored: number }>
}

export function createYoutubeService(deps: {
  client: YoutubeClient
  repository: YoutubeVideoRepository
  now?: () => Date
}): YoutubeService {
  const now = deps.now ?? (() => new Date())

  return {
    async fetchAndStoreAnalystVideos(input) {
      const query = input.query.trim()
      if (query.length === 0) {
        throw new Error('query is required')
      }

      const limit = Math.min(
        Math.max(input.limit ?? DEFAULT_VIDEO_FETCH_LIMIT, 1),
        MAX_VIDEO_FETCH_LIMIT,
      )

      const hits = await deps.client.searchChannelVideos({ query, limit })
      const fetchedAt = now().toISOString()
      const records: YoutubeVideoRecord[] = hits.map((hit) => ({
        videoId: hit.videoId,
        channelId: hit.channelId,
        title: hit.title,
        description: hit.description,
        publishedAt: hit.publishedAt,
        channelTitle: hit.channelTitle,
        query,
        fetchedAt,
        updatedAt: fetchedAt,
      }))

      const stored = await deps.repository.upsertMany(records)
      return { videos: stored, stored: stored.length }
    },
  }
}
