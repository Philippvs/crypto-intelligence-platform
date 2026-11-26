import { collection, getDocs } from 'firebase/firestore'

import { firestore } from '../firebase'
import { parseExchangeDocument, type ExchangeDocument } from './exchangeSchemas'

export async function listExchanges(userId: string): Promise<ExchangeDocument[]> {
  const snapshot = await getDocs(collection(firestore, 'users', userId, 'exchanges'))
  return snapshot.docs
    .map((doc) => parseExchangeDocument(doc.id, doc.data()))
    .filter((row): row is ExchangeDocument => row !== null)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}
