import { collection, doc, getDoc, getDocs, limit, orderBy, query, where } from 'firebase/firestore'
import { httpsCallable } from 'firebase/functions'
import * as v from 'valibot'

import { firebaseFunctions, firestore } from '../firebase'
import {
  dataCheckSchema,
  moonshotCoinSchema,
  moonshotSearchSchema,
  outcomeSummarySchema,
  storedNoteSchema,
  type CoinMark,
  type CoinNote,
  type DataCheck,
  type MoonshotCoin,
  type MoonshotSearch,
  type OutcomeSummary,
} from './moonshotSchemas'
import { userRoleSchema } from './schemas'

export type MoonshotOverview = {
  coins: MoonshotCoin[]
  /** Newest first. */
  searches: MoonshotSearch[]
  /** Null before the first refresh of all coins. */
  dataCheck: DataCheck | null
  /** Null before the first daily run. */
  outcomes: OutcomeSummary | null
  /** Stored coins that do not match the expected format. */
  unreadable: number
}

/** Enough to find the last search of every group. */
const RECENT_SEARCHES = 20

export async function getMoonshotOverview(): Promise<MoonshotOverview> {
  const [coins, searches, check, outcome] = await Promise.all([
    getDocs(collection(firestore, 'moonshotCoins')),
    getDocs(
      query(
        collection(firestore, 'moonshotSearches'),
        orderBy('finishedAt', 'desc'),
        limit(RECENT_SEARCHES),
      ),
    ),
    getDoc(doc(firestore, 'moonshotChecks', 'latest')),
    getDoc(doc(firestore, 'moonshotChecks', 'outcomes')),
  ])
  const readable = coins.docs.flatMap((row) => {
    const parsed = v.safeParse(moonshotCoinSchema, row.data())
    return parsed.success ? [parsed.output] : []
  })
  const dataCheck = v.safeParse(dataCheckSchema, check.data())
  const outcomes = v.safeParse(outcomeSummarySchema, outcome.data())
  return {
    coins: readable,
    searches: searches.docs.flatMap((row) => {
      const parsed = v.safeParse(moonshotSearchSchema, row.data())
      return parsed.success ? [parsed.output] : []
    }),
    dataCheck: dataCheck.success ? dataCheck.output : null,
    outcomes: outcomes.success ? outcomes.output : null,
    unreadable: coins.size - readable.length,
  }
}

export type MoonshotCoinDetails = {
  coin: MoonshotCoin
  /** Newest first, without the current version. */
  olderNotes: CoinNote[]
}

export async function getMoonshotCoin(coinId: string): Promise<MoonshotCoinDetails | null> {
  const [snapshot, notes] = await Promise.all([
    getDoc(doc(firestore, 'moonshotCoins', coinId)),
    getDocs(query(collection(firestore, 'moonshotNotes'), where('coinId', '==', coinId))),
  ])
  if (!snapshot.exists()) return null
  const coin = v.parse(moonshotCoinSchema, snapshot.data())
  return {
    coin,
    olderNotes: notes.docs
      .map((row) => v.parse(storedNoteSchema, row.data()))
      .filter((note) => note.version !== coin.note?.version)
      .sort((a, b) => b.version - a.version),
  }
}

/** Only hides buttons. The server checks the role again for every change. */
export async function canEditMoonshot(userId: string): Promise<boolean> {
  const snapshot = await getDoc(doc(firestore, 'users', userId))
  const role = v.safeParse(userRoleSchema, snapshot.data()?.role)
  return role.success && role.output === 'admin'
}

export type MoonshotChange =
  | { type: 'mark'; coinId: string; mark: CoinMark }
  | { type: 'note'; coinId: string; text: string; baseVersion: number }
  | { type: 'refresh'; coinId: string }

const functionNames: Readonly<Record<MoonshotChange['type'], string>> = {
  mark: 'markMoonshotCoin',
  note: 'saveMoonshotNote',
  refresh: 'refreshMoonshotCoin',
}

export async function changeMoonshotCoin({ type, ...input }: MoonshotChange): Promise<void> {
  await httpsCallable<object, unknown>(firebaseFunctions, functionNames[type])(input)
}
