import { MORE_CRYPTO_CHANNEL_ID } from '../../config'

export type YoutubeSearchHit = {
  videoId: string
  title: string
  description: string
  publishedAt: string
  channelId: string
  channelTitle: string
}

export type YoutubeClient = {
  searchChannelVideos: (input: { query: string; limit: number }) => Promise<YoutubeSearchHit[]>
}

type YoutubeSearchListResponse = {
  items?: Array<{
    id?: { videoId?: string }
    snippet?: {
      title?: string
      description?: string
      publishedAt?: string
      channelId?: string
      channelTitle?: string
    }
  }>
  error?: { message?: string }
}

type YoutubeVideosListResponse = {
  items?: Array<{
    id?: string
    snippet?: {
      title?: string
      description?: string
      publishedAt?: string
      channelId?: string
      channelTitle?: string
    }
  }>
  error?: { message?: string }
}

export function createYoutubeDataApiClient(apiKey: string): YoutubeClient {
  if (apiKey.length === 0) {
    throw new Error('YouTube API key is required')
  }

  return {
    async searchChannelVideos({ query, limit }) {
      const searchUrl = new URL('https://www.googleapis.com/youtube/v3/search')
      searchUrl.searchParams.set('part', 'snippet')
      searchUrl.searchParams.set('channelId', MORE_CRYPTO_CHANNEL_ID)
      searchUrl.searchParams.set('q', query)
      searchUrl.searchParams.set('type', 'video')
      searchUrl.searchParams.set('order', 'date')
      searchUrl.searchParams.set('maxResults', String(limit))
      searchUrl.searchParams.set('key', apiKey)

      const searchResponse = await fetch(searchUrl)
      const searchBody = (await searchResponse.json()) as YoutubeSearchListResponse
      if (!searchResponse.ok) {
        throw new Error(
          searchBody.error?.message ?? `YouTube search failed (${searchResponse.status})`,
        )
      }

      const ids = (searchBody.items ?? [])
        .map((item) => item.id?.videoId)
        .filter((id): id is string => typeof id === 'string' && id.length > 0)

      if (ids.length === 0) return []

      const videosUrl = new URL('https://www.googleapis.com/youtube/v3/videos')
      videosUrl.searchParams.set('part', 'snippet')
      videosUrl.searchParams.set('id', ids.join(','))
      videosUrl.searchParams.set('key', apiKey)

      const videosResponse = await fetch(videosUrl)
      const videosBody = (await videosResponse.json()) as YoutubeVideosListResponse
      if (!videosResponse.ok) {
        throw new Error(
          videosBody.error?.message ?? `YouTube videos failed (${videosResponse.status})`,
        )
      }

      return (videosBody.items ?? [])
        .map((item): YoutubeSearchHit | null => {
          const videoId = item.id
          const snippet = item.snippet
          if (!videoId || !snippet?.title || !snippet.publishedAt) return null
          return {
            videoId,
            title: snippet.title,
            description: snippet.description ?? '',
            publishedAt: snippet.publishedAt,
            channelId: snippet.channelId ?? MORE_CRYPTO_CHANNEL_ID,
            channelTitle: snippet.channelTitle ?? 'More Crypto',
          }
        })
        .filter((hit): hit is YoutubeSearchHit => hit !== null)
    },
  }
}
