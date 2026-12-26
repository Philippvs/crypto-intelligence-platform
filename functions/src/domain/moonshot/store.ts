import { getFirestore } from 'firebase-admin/firestore'

import { stripUndefinedDeep } from '../analyses/repository'
import type {
  CoinOutcome,
  DataCheck,
  MoonshotCoin,
  MoonshotSearch,
  OutcomeSummary,
  StoredNote,
  StoredScore,
} from './model'

export type CoinChange<Result> = {
  coin?: MoonshotCoin
  note?: StoredNote
  /** Replaces the score of the same day. */
  score?: StoredScore
  result: Result
}

export type MoonshotStore = {
  /** Server-controlled `users/{uid}.role`. */
  getUserRole: (userId: string) => Promise<string | null>
  getCoin: (id: string) => Promise<MoonshotCoin | null>
  listCoins: () => Promise<MoonshotCoin[]>
  /**
   * Atomic. `sameProject` holds the other coins that share one of `projectKeys`.
   * Nothing is written when `change` throws or returns no coin.
   */
  changeCoin: <Result>(
    id: string,
    projectKeys: readonly string[],
    change: (coin: MoonshotCoin | null, sameProject: MoonshotCoin[]) => CoinChange<Result>,
  ) => Promise<Result>
  /** Newest first. */
  listNotes: (coinId: string) => Promise<StoredNote[]>
  saveSearch: (search: MoonshotSearch) => Promise<void>
  /** Newest first. */
  listSearches: (limit: number) => Promise<MoonshotSearch[]>
  /** Null before the first refresh of all coins. */
  getDataCheck: () => Promise<DataCheck | null>
  /** Replaces the last one. */
  saveDataCheck: (check: DataCheck) => Promise<void>
  listOutcomes: () => Promise<CoinOutcome[]>
  saveOutcome: (outcome: CoinOutcome) => Promise<void>
  /** Replaces the last one. */
  saveOutcomeSummary: (summary: OutcomeSummary) => Promise<void>
}

export function createFirestoreMoonshotStore(): MoonshotStore {
  const db = getFirestore()
  const coins = db.collection('moonshotCoins')
  const notes = db.collection('moonshotNotes')
  const scores = db.collection('moonshotScoreHistory')
  const searches = db.collection('moonshotSearches')
  const lastCheck = db.collection('moonshotChecks').doc('latest')
  const outcomes = db.collection('moonshotOutcomes')
  const outcomeSummary = db.collection('moonshotChecks').doc('outcomes')

  return {
    async getUserRole(userId) {
      const snapshot = await db.collection('users').doc(userId).get()
      const role: unknown = snapshot.data()?.role
      return typeof role === 'string' ? role : null
    },
    async getCoin(id) {
      const snapshot = await coins.doc(id).get()
      return snapshot.exists ? (snapshot.data() as MoonshotCoin) : null
    },
    async listCoins() {
      const snapshot = await coins.get()
      return snapshot.docs.map((doc) => doc.data() as MoonshotCoin)
    },
    changeCoin(id, projectKeys, change) {
      return db.runTransaction(async (tx) => {
        const current = await tx.get(coins.doc(id))
        const related =
          projectKeys.length === 0
            ? []
            : (
                await tx.get(coins.where('projectKeys', 'array-contains-any', [...projectKeys]))
              ).docs.map((doc) => doc.data() as MoonshotCoin)
        const { coin, note, score, result } = change(
          current.exists ? (current.data() as MoonshotCoin) : null,
          related.filter((other) => other.id !== id),
        )
        if (coin !== undefined) tx.set(coins.doc(id), stripUndefinedDeep(coin))
        if (note !== undefined) tx.create(notes.doc(note.id), stripUndefinedDeep(note))
        if (score !== undefined) tx.set(scores.doc(score.id), stripUndefinedDeep(score))
        return result
      })
    },
    async listNotes(coinId) {
      const snapshot = await notes.where('coinId', '==', coinId).get()
      return snapshot.docs
        .map((doc) => doc.data() as StoredNote)
        .sort((a, b) => b.version - a.version)
    },
    async saveSearch(search) {
      await searches.doc(search.id).set(stripUndefinedDeep(search))
    },
    async listSearches(limit) {
      const snapshot = await searches.orderBy('finishedAt', 'desc').limit(limit).get()
      return snapshot.docs.map((doc) => doc.data() as MoonshotSearch)
    },
    async getDataCheck() {
      const snapshot = await lastCheck.get()
      return snapshot.exists ? (snapshot.data() as DataCheck) : null
    },
    async saveDataCheck(check) {
      await lastCheck.set(stripUndefinedDeep(check))
    },
    async listOutcomes() {
      const snapshot = await outcomes.get()
      return snapshot.docs.map((doc) => doc.data() as CoinOutcome)
    },
    async saveOutcome(outcome) {
      await outcomes.doc(outcome.id).set(stripUndefinedDeep(outcome))
    },
    async saveOutcomeSummary(summary) {
      await outcomeSummary.set(stripUndefinedDeep(summary))
    },
  }
}
