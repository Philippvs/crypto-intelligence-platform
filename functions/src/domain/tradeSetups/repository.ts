import { getFirestore } from 'firebase-admin/firestore'

import { stripUndefinedDeep } from '../analyses/repository'
import type { SetupStatus, TradeSetupDocument, TradeSetupRevision } from './schema'

const COLLECTION = 'tradeSetups'

export type TradeSetupRepository = {
  getById: (id: string) => Promise<TradeSetupDocument | null>
  list: (input: {
    asset?: string
    statuses?: SetupStatus[]
    limit: number
  }) => Promise<TradeSetupDocument[]>
  create: (document: TradeSetupDocument) => Promise<TradeSetupDocument>
  updateWithRevision: (input: {
    next: TradeSetupDocument
    previous: TradeSetupDocument
    revisedAt: string
  }) => Promise<TradeSetupDocument>
}

export function createTradeSetupRepository(): TradeSetupRepository {
  const db = getFirestore()

  return {
    async getById(id) {
      const snapshot = await db.collection(COLLECTION).doc(id).get()
      if (!snapshot.exists) return null
      return snapshot.data() as TradeSetupDocument
    },

    async list({ asset, statuses, limit }) {
      const snapshot = await db.collection(COLLECTION).get()
      let rows = snapshot.docs.map((doc) => doc.data() as TradeSetupDocument)
      if (asset !== undefined && asset.length > 0) {
        const normalized = asset.toUpperCase()
        rows = rows.filter((row) => row.asset === normalized)
      }
      if (statuses !== undefined && statuses.length > 0) {
        const allowed = new Set(statuses)
        rows = rows.filter((row) => allowed.has(row.status))
      }
      return rows
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
        .slice(0, limit)
    },

    async create(document) {
      const sanitized = stripUndefinedDeep(document)
      await db.collection(COLLECTION).doc(document.id).create(sanitized)
      return sanitized
    },

    async updateWithRevision({ next, previous, revisedAt }) {
      const revisionId = `r${previous.revision}-${revisedAt.replace(/[:.]/g, '-')}`
      const { createdBy: _createdBy, ...previousFields } = previous
      const revision: TradeSetupRevision = {
        ...previousFields,
        headId: previous.id,
        revisedAt,
      }

      const batch = db.batch()
      const headRef = db.collection(COLLECTION).doc(next.id)
      const revRef = headRef.collection('revisions').doc(revisionId)
      batch.set(revRef, stripUndefinedDeep(revision))
      batch.set(headRef, stripUndefinedDeep(next))
      await batch.commit()
      return stripUndefinedDeep(next)
    },
  }
}
