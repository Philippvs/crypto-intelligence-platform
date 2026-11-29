import { addDoc, collection } from 'firebase/firestore'

import { firestore } from '../firebase'
import {
  parseCreateExchangeInput,
  type CreateExchangeInput,
  type ExchangeDocument,
} from './exchangeSchemas'
import { listExchanges } from './listExchanges'

export async function createExchange(
  userId: string,
  raw: CreateExchangeInput,
): Promise<ExchangeDocument> {
  const input = parseCreateExchangeInput(raw)
  if (input.venue === 'paper') {
    const existing = await listExchanges(userId)
    if (existing.some((row) => row.venue === 'paper')) {
      throw new Error('You already have a Paper exchange. Only one is allowed.')
    }
  }
  const createdAt = new Date().toISOString()
  const label = input.label.trim()
  const quoteCurrency = input.quoteCurrency

  if (input.venue === 'paper') {
    const payload = {
      venue: 'paper' as const,
      label,
      mode: 'simulated' as const,
      quoteCurrency,
      createdAt,
    }
    const ref = await addDoc(collection(firestore, 'users', userId, 'exchanges'), payload)
    return { id: ref.id, ...payload }
  }

  const payload = {
    venue: 'okx' as const,
    label,
    mode: 'preview' as const,
    quoteCurrency,
    createdAt,
  }
  const ref = await addDoc(collection(firestore, 'users', userId, 'exchanges'), payload)
  return { id: ref.id, ...payload }
}
