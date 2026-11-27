import { useQuery } from '@tanstack/react-query'

import { getYoutubeVideosByIds } from '../data/getYoutubeVideos'
import { queryKeyOf } from './queryKeys'

export function useYoutubeVideos(videoIds: readonly string[], enabled: boolean) {
  return useQuery({
    queryKey: queryKeyOf('youtubeVideos', ...videoIds),
    queryFn: () => getYoutubeVideosByIds(videoIds),
    enabled: enabled && videoIds.length > 0,
  })
}
