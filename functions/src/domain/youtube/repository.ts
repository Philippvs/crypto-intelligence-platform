import { getFirestore } from 'firebase-admin/firestore'

import type { YoutubeVideoRecord } from './types'

const COLLECTION = 'youtubeVideos'

export type YoutubeVideoRepository = {
  upsertMany: (videos: YoutubeVideoRecord[]) => Promise<YoutubeVideoRecord[]>
}

export function createYoutubeVideoRepository(): YoutubeVideoRepository {
  const db = getFirestore()

  return {
    async upsertMany(videos) {
      if (videos.length === 0) return []
      const batch = db.batch()
      for (const video of videos) {
        batch.set(db.collection(COLLECTION).doc(video.videoId), video, { merge: true })
      }
      await batch.commit()
      return videos
    },
  }
}
