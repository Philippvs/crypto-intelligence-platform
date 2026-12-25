import { getFirestore } from 'firebase-admin/firestore'

import { stripUndefinedDeep } from '../domain/analyses/repository'

/** One connection between a user and ChatGPT. Codes and tokens are stored as hashes only. */
export type ChatGptGrant = {
  id: string
  userId: string
  createdAt: string
  code: { hash: string; challenge: string; expiresAt: string; usedAt?: string }
  /** More than one, because ChatGPT may still use the last token while it fetches the next. */
  accessTokens: Array<{ hash: string; expiresAt: string }>
  refreshToken?: { hash: string; expiresAt: string }
  previousRefreshToken?: { hash: string; replacedAt: string }
  revokedAt?: string
}

export type GrantStore = {
  create: (grant: ChatGptGrant) => Promise<void>
  get: (id: string) => Promise<ChatGptGrant | null>
  listByUser: (userId: string) => Promise<ChatGptGrant[]>
  /** Atomic. `next` is stored even when the result is a refusal, for example a revocation. */
  update: <Result>(
    id: string,
    change: (grant: ChatGptGrant | null) => { next?: ChatGptGrant; result: Result },
  ) => Promise<Result>
}

/** Not listed in firestore.rules, so no client can read or write it. */
const COLLECTION = 'chatgptGrants'

export function createFirestoreGrantStore(): GrantStore {
  const db = getFirestore()
  const grants = db.collection(COLLECTION)
  return {
    async create(grant) {
      await grants.doc(grant.id).create(stripUndefinedDeep(grant))
    },
    async get(id) {
      const snapshot = await grants.doc(id).get()
      return snapshot.exists ? (snapshot.data() as ChatGptGrant) : null
    },
    async listByUser(userId) {
      const snapshot = await grants.where('userId', '==', userId).get()
      return snapshot.docs.map((doc) => doc.data() as ChatGptGrant)
    },
    update(id, change) {
      return db.runTransaction(async (tx) => {
        const snapshot = await tx.get(grants.doc(id))
        const { next, result } = change(snapshot.exists ? (snapshot.data() as ChatGptGrant) : null)
        if (next !== undefined) tx.set(grants.doc(id), stripUndefinedDeep(next))
        return result
      })
    },
  }
}
