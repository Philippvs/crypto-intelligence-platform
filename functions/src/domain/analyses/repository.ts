import { getFirestore } from 'firebase-admin/firestore'

import type { AnalysisDocument } from './schema'

const COLLECTION = 'analyses'

/** Firestore rejects `undefined` anywhere in a document payload. */
export function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefinedDeep(item)) as T
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
      if (nested === undefined) continue
      out[key] = stripUndefinedDeep(nested)
    }
    return out as T
  }
  return value
}

export type AnalysisRepository = {
  create: (document: AnalysisDocument) => Promise<AnalysisDocument>
  getById: (id: string) => Promise<AnalysisDocument | null>
  listByAsset: (asset: string, limit: number) => Promise<AnalysisDocument[]>
}

export function createAnalysisRepository(): AnalysisRepository {
  const db = getFirestore()

  return {
    async create(document) {
      const ref = db.collection(COLLECTION).doc(document.id)
      const existing = await ref.get()
      if (existing.exists) {
        throw new Error(
          `Analysis ${document.id} already exists; append-only store forbids overwrite`,
        )
      }
      const sanitized = stripUndefinedDeep(document)
      await ref.create(sanitized)
      return sanitized
    },

    async getById(id) {
      const snapshot = await db.collection(COLLECTION).doc(id).get()
      if (!snapshot.exists) return null
      return snapshot.data() as AnalysisDocument
    },

    async listByAsset(asset, limit) {
      // Equality-only + in-memory sort: works while composite indexes build
      // and is enough for a personal append-only store.
      const snapshot = await db.collection(COLLECTION).where('asset', '==', asset).get()

      return snapshot.docs
        .map((doc) => doc.data() as AnalysisDocument)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, limit)
    },
  }
}
