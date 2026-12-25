import { getFirestore } from 'firebase-admin/firestore'

import { stripUndefinedDeep } from '../analyses/repository'
import type { PaperBracket } from './brackets'
import type {
  PaperAccount,
  PaperFill,
  PaperMarketSync,
  PaperOrder,
  PaperPortfolioSnapshot,
  PaperPosition,
  PaperPositionCycle,
} from './schema'
import { PAPER_ACCOUNT_ID, symbolIdFromPair } from './schema'

function userRoot(userId: string) {
  return getFirestore().collection('users').doc(userId)
}

export type PaperLedgerTransaction = {
  getAccount: () => Promise<PaperAccount | null>
  getOrder: (orderId: string) => Promise<PaperOrder | null>
  getPosition: (symbol: string) => Promise<PaperPosition | null>
  getBracket: (bracketId: string) => Promise<PaperBracket | null>
  listOpenOrders: () => Promise<PaperOrder[]>
  listOpenBrackets: () => Promise<PaperBracket[]>
  getOpenCycle: (symbol: string) => Promise<PaperPositionCycle | null>
  saveAccount: (account: PaperAccount) => void
  saveOrder: (order: PaperOrder) => void
  savePosition: (position: PaperPosition) => void
  saveBracket: (bracket: PaperBracket) => void
  saveCycle: (cycle: PaperPositionCycle) => void
  /** Fails the transaction when the fill already exists. */
  createFill: (fill: PaperFill) => void
}

export type PaperExchangeLink = {
  id: string
  venue: string
  mode: string
  label: string
}

export type PaperTradingRepository = {
  /** Owner-scoped exchange doc under users/{userId}/exchanges/{exchangeId}. */
  getExchange: (userId: string, exchangeId: string) => Promise<PaperExchangeLink | null>
  getAccount: (userId: string) => Promise<PaperAccount | null>
  createAccountIfAbsent: (
    userId: string,
    account: PaperAccount,
    initialSnapshot: PaperPortfolioSnapshot,
  ) => Promise<{ account: PaperAccount; created: boolean }>
  saveAccount: (userId: string, account: PaperAccount) => Promise<PaperAccount>
  listOpenOrders: (userId: string) => Promise<PaperOrder[]>
  listOrders: (userId: string) => Promise<PaperOrder[]>
  getOrder: (userId: string, orderId: string) => Promise<PaperOrder | null>
  saveOrder: (userId: string, order: PaperOrder) => Promise<PaperOrder>
  listPositions: (userId: string) => Promise<PaperPosition[]>
  getPosition: (userId: string, symbol: string) => Promise<PaperPosition | null>
  savePosition: (userId: string, position: PaperPosition) => Promise<PaperPosition>
  getMarketSync: (userId: string, symbol: string) => Promise<PaperMarketSync | null>
  saveMarketSync: (userId: string, sync: PaperMarketSync) => Promise<PaperMarketSync>
  getFill: (userId: string, fillId: string) => Promise<PaperFill | null>
  listFills: (userId: string, limit?: number) => Promise<PaperFill[]>
  listSnapshots: (userId: string) => Promise<PaperPortfolioSnapshot[]>
  getSnapshotById: (userId: string, snapshotId: string) => Promise<PaperPortfolioSnapshot | null>
  saveSnapshot: (
    userId: string,
    snapshot: PaperPortfolioSnapshot,
  ) => Promise<PaperPortfolioSnapshot>
  listOpenCycles: (userId: string) => Promise<PaperPositionCycle[]>
  listClosedCycles: (userId: string) => Promise<PaperPositionCycle[]>
  getOpenCycleForSymbol: (userId: string, symbol: string) => Promise<PaperPositionCycle | null>
  saveCycle: (userId: string, cycle: PaperPositionCycle) => Promise<PaperPositionCycle>
  /**
   * Atomically apply a committed fill batch: fills, orders, account, positions,
   * cycles, and market sync cursors. Caller supplies the full next state.
   */
  commitFillBatch: (input: {
    userId: string
    account: PaperAccount
    fills: PaperFill[]
    orders: PaperOrder[]
    positions: PaperPosition[]
    cycles: PaperPositionCycle[]
    syncs: PaperMarketSync[]
    brackets?: PaperBracket[]
  }) => Promise<void>
  getBracket: (userId: string, bracketId: string) => Promise<PaperBracket | null>
  listBrackets: (userId: string) => Promise<PaperBracket[]>
  saveBracket: (userId: string, bracket: PaperBracket) => Promise<PaperBracket>
  /**
   * Run `work` atomically. Reads see the stored state; writes are applied together
   * after `work` resolves, and not at all when it throws. `work` may run repeatedly.
   */
  runLedgerTransaction: <Result>(
    userId: string,
    work: (tx: PaperLedgerTransaction) => Promise<Result>,
  ) => Promise<Result>
}

export function createPaperTradingRepository(): PaperTradingRepository {
  return {
    async getExchange(userId, exchangeId) {
      const snap = await userRoot(userId).collection('exchanges').doc(exchangeId).get()
      if (!snap.exists) return null
      const data = snap.data() as { venue?: string; mode?: string; label?: string }
      if (!data.venue || !data.mode || !data.label) return null
      return { id: snap.id, venue: data.venue, mode: data.mode, label: data.label }
    },

    async getAccount(userId) {
      const snap = await userRoot(userId).collection('paperAccounts').doc(PAPER_ACCOUNT_ID).get()
      if (!snap.exists) return null
      return snap.data() as PaperAccount
    },

    async createAccountIfAbsent(userId, account, initialSnapshot) {
      const db = getFirestore()
      const accountRef = userRoot(userId).collection('paperAccounts').doc(PAPER_ACCOUNT_ID)
      const snapshotRef = userRoot(userId).collection('paperSnapshots').doc(initialSnapshot.id)

      return db.runTransaction(async (tx) => {
        const existing = await tx.get(accountRef)
        if (existing.exists) {
          return { account: existing.data() as PaperAccount, created: false }
        }
        tx.create(accountRef, stripUndefinedDeep(account))
        tx.create(snapshotRef, stripUndefinedDeep(initialSnapshot))
        return { account, created: true }
      })
    },

    async saveAccount(userId, account) {
      const ref = userRoot(userId).collection('paperAccounts').doc(account.id)
      await ref.set(stripUndefinedDeep(account), { merge: true })
      return account
    },

    async listOpenOrders(userId) {
      const snap = await userRoot(userId)
        .collection('paperOrders')
        .where('status', '==', 'OPEN')
        .get()
      return snap.docs.map((doc) => doc.data() as PaperOrder)
    },

    async listOrders(userId) {
      const snap = await userRoot(userId).collection('paperOrders').get()
      return snap.docs.map((doc) => doc.data() as PaperOrder)
    },

    async getOrder(userId, orderId) {
      const snap = await userRoot(userId).collection('paperOrders').doc(orderId).get()
      if (!snap.exists) return null
      return snap.data() as PaperOrder
    },

    async saveOrder(userId, order) {
      await userRoot(userId).collection('paperOrders').doc(order.id).set(stripUndefinedDeep(order))
      return order
    },

    async listPositions(userId) {
      const snap = await userRoot(userId).collection('paperPositions').get()
      return snap.docs.map((doc) => doc.data() as PaperPosition)
    },

    async getPosition(userId, symbol) {
      const snap = await userRoot(userId)
        .collection('paperPositions')
        .doc(symbolIdFromPair(symbol))
        .get()
      if (!snap.exists) return null
      return snap.data() as PaperPosition
    },

    async savePosition(userId, position) {
      await userRoot(userId)
        .collection('paperPositions')
        .doc(symbolIdFromPair(position.symbol))
        .set(stripUndefinedDeep(position))
      return position
    },

    async getMarketSync(userId, symbol) {
      const snap = await userRoot(userId)
        .collection('paperMarketSync')
        .doc(symbolIdFromPair(symbol))
        .get()
      if (!snap.exists) return null
      return snap.data() as PaperMarketSync
    },

    async saveMarketSync(userId, sync) {
      await userRoot(userId)
        .collection('paperMarketSync')
        .doc(symbolIdFromPair(sync.symbol))
        .set(stripUndefinedDeep(sync))
      return sync
    },

    async getFill(userId, fillId) {
      const snap = await userRoot(userId).collection('paperFills').doc(fillId).get()
      if (!snap.exists) return null
      return snap.data() as PaperFill
    },

    async listFills(userId, limit = 50) {
      const snap = await userRoot(userId).collection('paperFills').get()
      const fills = snap.docs.map((doc) => doc.data() as PaperFill)
      fills.sort((a, b) => b.executedAt.localeCompare(a.executedAt))
      return fills.slice(0, limit)
    },

    async listSnapshots(userId) {
      const snap = await userRoot(userId).collection('paperSnapshots').get()
      const rows = snap.docs.map((doc) => doc.data() as PaperPortfolioSnapshot)
      rows.sort((a, b) => a.timestamp.localeCompare(b.timestamp))
      return rows
    },

    async getSnapshotById(userId, snapshotId) {
      const snap = await userRoot(userId).collection('paperSnapshots').doc(snapshotId).get()
      if (!snap.exists) return null
      return snap.data() as PaperPortfolioSnapshot
    },

    async saveSnapshot(userId, snapshot) {
      const ref = userRoot(userId).collection('paperSnapshots').doc(snapshot.id)
      const existing = await ref.get()
      if (existing.exists) {
        return existing.data() as PaperPortfolioSnapshot
      }
      await ref.create(stripUndefinedDeep(snapshot))
      return snapshot
    },

    async listOpenCycles(userId) {
      const snap = await userRoot(userId)
        .collection('paperPositionCycles')
        .where('status', '==', 'OPEN')
        .get()
      return snap.docs.map((doc) => doc.data() as PaperPositionCycle)
    },

    async listClosedCycles(userId) {
      const snap = await userRoot(userId)
        .collection('paperPositionCycles')
        .where('status', '==', 'CLOSED')
        .get()
      return snap.docs.map((doc) => doc.data() as PaperPositionCycle)
    },

    async getOpenCycleForSymbol(userId, symbol) {
      const snap = await userRoot(userId)
        .collection('paperPositionCycles')
        .where('status', '==', 'OPEN')
        .where('symbol', '==', symbol)
        .get()
      if (snap.empty) return null
      return snap.docs[0].data() as PaperPositionCycle
    },

    async saveCycle(userId, cycle) {
      await userRoot(userId)
        .collection('paperPositionCycles')
        .doc(cycle.id)
        .set(stripUndefinedDeep(cycle))
      return cycle
    },

    async commitFillBatch({ userId, account, fills, orders, positions, cycles, syncs, brackets }) {
      const db = getFirestore()
      const batch = db.batch()
      const root = userRoot(userId)

      batch.set(root.collection('paperAccounts').doc(account.id), stripUndefinedDeep(account), {
        merge: true,
      })

      for (const fill of fills) {
        batch.create(root.collection('paperFills').doc(fill.id), stripUndefinedDeep(fill))
      }
      for (const order of orders) {
        batch.set(root.collection('paperOrders').doc(order.id), stripUndefinedDeep(order))
      }
      for (const position of positions) {
        batch.set(
          root.collection('paperPositions').doc(symbolIdFromPair(position.symbol)),
          stripUndefinedDeep(position),
        )
      }
      for (const cycle of cycles) {
        batch.set(root.collection('paperPositionCycles').doc(cycle.id), stripUndefinedDeep(cycle))
      }
      for (const sync of syncs) {
        batch.set(
          root.collection('paperMarketSync').doc(symbolIdFromPair(sync.symbol)),
          stripUndefinedDeep(sync),
        )
      }
      if (brackets) {
        for (const bracket of brackets) {
          batch.set(root.collection('paperBrackets').doc(bracket.id), stripUndefinedDeep(bracket))
        }
      }

      await batch.commit()
    },

    async getBracket(userId, bracketId) {
      const snap = await userRoot(userId).collection('paperBrackets').doc(bracketId).get()
      if (!snap.exists) return null
      return snap.data() as PaperBracket
    },

    async listBrackets(userId) {
      const snap = await userRoot(userId).collection('paperBrackets').get()
      const rows = snap.docs.map((doc) => doc.data() as PaperBracket)
      rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      return rows
    },

    async saveBracket(userId, bracket) {
      await userRoot(userId)
        .collection('paperBrackets')
        .doc(bracket.id)
        .set(stripUndefinedDeep(bracket))
      return bracket
    },

    async runLedgerTransaction(userId, work) {
      const root = userRoot(userId)
      const accountRef = root.collection('paperAccounts').doc(PAPER_ACCOUNT_ID)
      const orderRef = (orderId: string) => root.collection('paperOrders').doc(orderId)
      const positionRef = (symbol: string) =>
        root.collection('paperPositions').doc(symbolIdFromPair(symbol))
      const bracketRef = (bracketId: string) => root.collection('paperBrackets').doc(bracketId)

      return getFirestore().runTransaction(async (tx) => {
        // Firestore requires all reads before the first write.
        const writes: Array<() => void> = []

        const result = await work({
          getAccount: async () => ((await tx.get(accountRef)).data() as PaperAccount) ?? null,
          getOrder: async (orderId) =>
            ((await tx.get(orderRef(orderId))).data() as PaperOrder) ?? null,
          getPosition: async (symbol) =>
            ((await tx.get(positionRef(symbol))).data() as PaperPosition) ?? null,
          getBracket: async (bracketId) =>
            ((await tx.get(bracketRef(bracketId))).data() as PaperBracket) ?? null,
          listOpenOrders: async () => {
            const snap = await tx.get(root.collection('paperOrders').where('status', '==', 'OPEN'))
            return snap.docs.map((doc) => doc.data() as PaperOrder)
          },
          listOpenBrackets: async () => {
            const snap = await tx.get(
              root.collection('paperBrackets').where('status', '==', 'OPEN'),
            )
            return snap.docs.map((doc) => doc.data() as PaperBracket)
          },
          getOpenCycle: async (symbol) => {
            const snap = await tx.get(
              root.collection('paperPositionCycles').where('status', '==', 'OPEN'),
            )
            const cycles = snap.docs.map((doc) => doc.data() as PaperPositionCycle)
            return cycles.find((cycle) => cycle.symbol === symbol) ?? null
          },
          saveAccount: (account) => {
            writes.push(() => tx.set(accountRef, stripUndefinedDeep(account), { merge: true }))
          },
          saveOrder: (order) => {
            writes.push(() => tx.set(orderRef(order.id), stripUndefinedDeep(order)))
          },
          savePosition: (position) => {
            writes.push(() => tx.set(positionRef(position.symbol), stripUndefinedDeep(position)))
          },
          saveBracket: (bracket) => {
            writes.push(() => tx.set(bracketRef(bracket.id), stripUndefinedDeep(bracket)))
          },
          saveCycle: (cycle) => {
            const ref = root.collection('paperPositionCycles').doc(cycle.id)
            writes.push(() => tx.set(ref, stripUndefinedDeep(cycle)))
          },
          createFill: (fill) => {
            const ref = root.collection('paperFills').doc(fill.id)
            writes.push(() => tx.create(ref, stripUndefinedDeep(fill)))
          },
        })

        for (const write of writes) write()
        return result
      })
    },
  }
}
