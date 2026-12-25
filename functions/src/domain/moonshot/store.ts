import { getFirestore, type Query } from 'firebase-admin/firestore'

import { stripUndefinedDeep } from '../analyses/repository'
import type { MoonshotCollections } from './model'

type CollectionName = keyof MoonshotCollections

export type MoonshotReader = {
  get: <Name extends CollectionName>(
    collection: Name,
    id: string,
  ) => Promise<MoonshotCollections[Name] | null>
  /** Equality filters only, so no composite index is needed. Order is not defined. */
  list: <Name extends CollectionName>(
    collection: Name,
    where?: Partial<MoonshotCollections[Name]>,
  ) => Promise<Array<MoonshotCollections[Name]>>
}

/** Firestore rule: every read must happen before the first write. */
export type MoonshotTransaction = MoonshotReader & {
  /** Fails when the document exists. */
  create: <Name extends CollectionName>(
    collection: Name,
    document: MoonshotCollections[Name],
  ) => void
  set: <Name extends CollectionName>(collection: Name, document: MoonshotCollections[Name]) => void
}

export type MoonshotStore = MoonshotReader & {
  runTransaction: <Result>(
    work: (transaction: MoonshotTransaction) => Promise<Result>,
  ) => Promise<Result>
  /** Server-controlled `users/{uid}.role`. */
  getUserRole: (userId: string) => Promise<string | null>
}

export function createFirestoreMoonshotStore(): MoonshotStore {
  const db = getFirestore()

  const queryOf = (collection: CollectionName, where: object = {}): Query => {
    let query: Query = db.collection(collection)
    for (const [field, value] of Object.entries(where)) query = query.where(field, '==', value)
    return query
  }

  return {
    async get<Name extends CollectionName>(collection: Name, id: string) {
      const snapshot = await db.collection(collection).doc(id).get()
      return snapshot.exists ? (snapshot.data() as MoonshotCollections[Name]) : null
    },

    async list<Name extends CollectionName>(
      collection: Name,
      where?: Partial<MoonshotCollections[Name]>,
    ) {
      const snapshot = await queryOf(collection, where).get()
      return snapshot.docs.map((doc) => doc.data() as MoonshotCollections[Name])
    },

    runTransaction(work) {
      return db.runTransaction((tx) =>
        work({
          async get<Name extends CollectionName>(collection: Name, id: string) {
            const snapshot = await tx.get(db.collection(collection).doc(id))
            return snapshot.exists ? (snapshot.data() as MoonshotCollections[Name]) : null
          },
          async list<Name extends CollectionName>(
            collection: Name,
            where?: Partial<MoonshotCollections[Name]>,
          ) {
            const snapshot = await tx.get(queryOf(collection, where))
            return snapshot.docs.map((doc) => doc.data() as MoonshotCollections[Name])
          },
          create(collection, document) {
            tx.create(db.collection(collection).doc(document.id), stripUndefinedDeep(document))
          },
          set(collection, document) {
            tx.set(db.collection(collection).doc(document.id), stripUndefinedDeep(document))
          },
        }),
      )
    },

    async getUserRole(userId) {
      const snapshot = await db.collection('users').doc(userId).get()
      const role: unknown = snapshot.data()?.role
      return typeof role === 'string' ? role : null
    },
  }
}
