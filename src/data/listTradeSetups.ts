import { collection, getDocs } from 'firebase/firestore'

import { firestore } from '../firebase'
import { parseTradeSetupDocument, type TradeSetupDocument } from './tradeSetupSchemas'

const ACTIVE_DESK_STATUSES = new Set(['ACTIVE', 'TRIGGERED'])

export async function listTradeSetupsForDesk(): Promise<TradeSetupDocument[]> {
  const snapshot = await getDocs(collection(firestore, 'tradeSetups'))
  return snapshot.docs
    .map((doc) => parseTradeSetupDocument(doc.data()))
    .filter((row): row is TradeSetupDocument => row !== null)
    .filter((row) => ACTIVE_DESK_STATUSES.has(row.status))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
}
