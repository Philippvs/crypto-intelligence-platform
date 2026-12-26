import { collection, doc, getDoc, getDocs, limit, orderBy, query, where } from 'firebase/firestore'
import { httpsCallable } from 'firebase/functions'
import * as v from 'valibot'

import { firebaseFunctions, firestore } from '../firebase'
import {
  moonshotCoinSchema,
  moonshotSearchSchema,
  storedNoteSchema,
  type CoinMark,
  type CoinNote,
  type MoonshotCoin,
  type MoonshotSearch,
} from './moonshotSchemas'
import { userRoleSchema } from './schemas'

export type MoonshotOverview = {
  coins: MoonshotCoin[]
  /** Null before the first search. */
  lastSearch: MoonshotSearch | null
  /** Stored coins that do not match the expected format. */
  unreadable: number
}

export async function getMoonshotOverview(): Promise<MoonshotOverview> {
  const [coins, searches] = await Promise.all([
    getDocs(collection(firestore, 'moonshotCoins')),
    getDocs(
      query(collection(firestore, 'moonshotSearches'), orderBy('finishedAt', 'desc'), limit(1)),
    ),
  ])
  const readable = coins.docs.flatMap((row) => {
    const parsed = v.safeParse(moonshotCoinSchema, row.data())
    return parsed.success ? [parsed.output] : []
  })
  const search = v.safeParse(moonshotSearchSchema, searches.docs.at(0)?.data())
  return {
    coins: readable,
    lastSearch: search.success ? search.output : null,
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
