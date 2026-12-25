import { collection, doc, getDoc, getDocs, query, where } from 'firebase/firestore'
import { httpsCallable } from 'firebase/functions'
import * as v from 'valibot'

import { firebaseFunctions, firestore } from '../firebase'
import {
  parsePaperAccount,
  parsePaperBracket,
  parsePaperFill,
  parsePaperOrder,
  parsePaperPosition,
  parsePaperSnapshot,
  closePaperPositionResultSchema,
  paperRefreshResultSchema,
  type ClosePaperPositionResult,
  type PaperAccount,
  type PaperBracket,
  type PaperFill,
  type PaperOrder,
  type PaperPosition,
  type PaperRefreshResult,
  type PaperSnapshot,
} from './paperTradingSchemas'

export async function ensurePaperAccount(): Promise<{ account: PaperAccount; created: boolean }> {
  const callable = httpsCallable<Record<string, never>, unknown>(
    firebaseFunctions,
    'ensurePaperAccount',
  )
  const result = await callable({})
  const data = result.data as { account: unknown; created: boolean }
  const account = parsePaperAccount(data.account)
  if (!account) throw new Error('Invalid paper account response')
  return { account, created: Boolean(data.created) }
}

export type PlacePaperBracketInput = {
  exchangeId: string
  setupId: string
  setupRevision: number
  asset: string
  quoteCurrency: string
  direction: 'long'
  plan: unknown
}

export async function placePaperBracket(input: PlacePaperBracketInput): Promise<PaperBracket> {
  const callable = httpsCallable<PlacePaperBracketInput, unknown>(
    firebaseFunctions,
    'placePaperBracket',
  )
  const result = await callable(input)
  const bracket = parsePaperBracket((result.data as { bracket: unknown }).bracket)
  if (!bracket) throw new Error('Invalid placePaperBracket response')
  return bracket
}

export async function createPaperOrder(input: {
  exchangeId: string
  symbol: string
  side: 'BUY' | 'SELL'
  limitPrice: string
  quantity: string
  note?: string
}): Promise<PaperOrder> {
  const callable = httpsCallable<typeof input, unknown>(firebaseFunctions, 'createPaperOrder')
  const result = await callable(input)
  const order = parsePaperOrder((result.data as { order: unknown }).order)
  if (!order) throw new Error('Invalid createPaperOrder response')
  return order
}

export async function cancelPaperOrder(orderId: string): Promise<PaperOrder> {
  const callable = httpsCallable<{ orderId: string }, unknown>(
    firebaseFunctions,
    'cancelPaperOrder',
  )
  const result = await callable({ orderId })
  const order = parsePaperOrder((result.data as { order: unknown }).order)
  if (!order) throw new Error('Invalid cancelPaperOrder response')
  return order
}

export async function updatePaperSettings(input: { feeRate: string }): Promise<PaperAccount> {
  const callable = httpsCallable<typeof input, unknown>(firebaseFunctions, 'updatePaperSettings')
  const result = await callable(input)
  const account = parsePaperAccount((result.data as { account: unknown }).account)
  if (!account) throw new Error('Invalid updatePaperSettings response')
  return account
}

export async function refreshPaperTrading(): Promise<PaperRefreshResult> {
  const callable = httpsCallable<Record<string, never>, unknown>(
    firebaseFunctions,
    'refreshPaperTrading',
    // Catching up on a long history outlasts the SDK default of 70 s; the function stops at 300 s.
    { timeout: 310_000 },
  )
  const result = await callable({})
  return v.parse(paperRefreshResultSchema, result.data)
}

export async function closePaperPosition(input: {
  symbol: string
  exchangeId: string
}): Promise<ClosePaperPositionResult> {
  const callable = httpsCallable<typeof input, unknown>(
    firebaseFunctions,
    'closePaperPosition',
    // Catches up on price history first, like a refresh.
    { timeout: 310_000 },
  )
  const result = await callable(input)
  return v.parse(closePaperPositionResultSchema, result.data)
}

export async function getPaperAccount(userId: string): Promise<PaperAccount | null> {
  const snap = await getDoc(doc(firestore, 'users', userId, 'paperAccounts', 'default'))
  if (!snap.exists()) return null
  return parsePaperAccount(snap.data())
}

export async function listPaperOrders(userId: string): Promise<PaperOrder[]> {
  const snap = await getDocs(collection(firestore, 'users', userId, 'paperOrders'))
  return snap.docs
    .map((row) => parsePaperOrder(row.data()))
    .filter((row): row is PaperOrder => row !== null)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}

export async function listOpenPaperBrackets(userId: string): Promise<PaperBracket[]> {
  const snap = await getDocs(
    query(collection(firestore, 'users', userId, 'paperBrackets'), where('status', '==', 'OPEN')),
  )
  return snap.docs
    .map((row) => parsePaperBracket(row.data()))
    .filter((row): row is PaperBracket => row !== null)
}

export async function listPaperFills(userId: string): Promise<PaperFill[]> {
  const snap = await getDocs(collection(firestore, 'users', userId, 'paperFills'))
  return snap.docs
    .map((row) => parsePaperFill(row.data()))
    .filter((row): row is PaperFill => row !== null)
    .sort((a, b) => b.executedAt.localeCompare(a.executedAt))
}

export async function listPaperPositions(userId: string): Promise<PaperPosition[]> {
  const snap = await getDocs(collection(firestore, 'users', userId, 'paperPositions'))
  return snap.docs
    .map((row) => parsePaperPosition(row.data()))
    .filter((row): row is PaperPosition => row !== null)
    .sort((a, b) => a.symbol.localeCompare(b.symbol))
}

export async function listPaperSnapshots(userId: string): Promise<PaperSnapshot[]> {
  const snap = await getDocs(collection(firestore, 'users', userId, 'paperSnapshots'))
  return snap.docs
    .map((row) => parsePaperSnapshot(row.data()))
    .filter((row): row is PaperSnapshot => row !== null)
    .sort((a, b) => a.timestamp.localeCompare(b.timestamp))
}
