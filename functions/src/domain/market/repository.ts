import { getFirestore } from 'firebase-admin/firestore'

import type { MarketSnapshot, SpotPrice } from './types'

const COLLECTION = 'marketSnapshots'

export type MarketSnapshotRepository = {
  create: (spot: SpotPrice) => Promise<MarketSnapshot>
}

export function createMarketSnapshotRepository(): MarketSnapshotRepository {
  const db = getFirestore()

  return {
    async create(spot) {
      const ref = db.collection(COLLECTION).doc()
      const snapshot: MarketSnapshot = {
        ...spot,
        id: ref.id,
        createdAt: spot.fetchedAt,
      }
      await ref.set(snapshot)
      return snapshot
    },
  }
}
