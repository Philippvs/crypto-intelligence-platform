import { collection, documentId, getDocs, query, where } from 'firebase/firestore'
import * as v from 'valibot'

import { firestore } from '../firebase'

const videoSchema = v.object({
  videoId: v.string(),
  title: v.string(),
  publishedAt: v.string(),
  description: v.optional(v.string(), ''),
})

export type YoutubeVideoSummary = v.InferOutput<typeof videoSchema>

export async function getYoutubeVideosByIds(
  videoIds: readonly string[],
): Promise<YoutubeVideoSummary[]> {
  const unique = [...new Set(videoIds.filter((id) => id.length > 0))]
  if (unique.length === 0) return []

  // Firestore `in` supports max 30 values.
  const chunk = unique.slice(0, 30)
  const snapshot = await getDocs(
    query(collection(firestore, 'youtubeVideos'), where(documentId(), 'in', chunk)),
  )

  const byId = new Map<string, YoutubeVideoSummary>()
  for (const doc of snapshot.docs) {
    try {
      const parsed = v.parse(videoSchema, { videoId: doc.id, ...doc.data() })
      byId.set(doc.id, parsed)
    } catch {
      // skip invalid
    }
  }

  return chunk
    .map((id) => byId.get(id))
    .filter((item): item is YoutubeVideoSummary => item !== undefined)
}
