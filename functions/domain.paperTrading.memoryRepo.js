import { symbolIdFromPair } from './lib/domain/paperTrading/schema.js'

/** Market data stub for tests in which every pair is tradable. */
export const tradableMarket = { assertAvailable: async () => {} }

/** In-memory PaperTradingRepository for unit tests (no Firestore). */
export function createMemoryPaperRepository() {
  const accounts = new Map()
  const exchanges = new Map()
  const orders = new Map()
  const positions = new Map()
  const fills = new Map()
  const snapshots = []
  const syncs = new Map()
  const cycles = new Map()
  const brackets = new Map()
  let lastTransaction = Promise.resolve()

  function orderKey(userId, orderId) {
    return `${userId}:${orderId}`
  }
  function posKey(userId, symbol) {
    return `${userId}:${symbolIdFromPair(symbol)}`
  }
  function exchangeKey(userId, exchangeId) {
    return `${userId}:${exchangeId}`
  }

  const repository = {
    accounts,
    exchanges,
    orders,
    positions,
    fills,
    snapshots,
    syncs,
    cycles,
    brackets,

    async getExchange(userId, exchangeId) {
      return exchanges.get(exchangeKey(userId, exchangeId)) ?? null
    },

    async saveExchange(userId, exchange) {
      exchanges.set(exchangeKey(userId, exchange.id), structuredClone(exchange))
      return structuredClone(exchange)
    },

    async getAccount(userId) {
      return accounts.get(userId) ?? null
    },

    async createAccountIfAbsent(userId, account, initialSnapshot) {
      if (accounts.has(userId)) {
        return { account: accounts.get(userId), created: false }
      }
      accounts.set(userId, structuredClone(account))
      snapshots.push(structuredClone(initialSnapshot))
      return { account: structuredClone(account), created: true }
    },

    async saveAccount(userId, account) {
      accounts.set(userId, structuredClone(account))
      return structuredClone(account)
    },

    async listOpenOrders(userId) {
      return [...orders.values()]
        .filter((order) => order._userId === userId && order.status === 'OPEN')
        .map(stripUser)
    },

    async listOrders(userId) {
      return [...orders.values()].filter((order) => order._userId === userId).map(stripUser)
    },

    async getOrder(userId, orderId) {
      const order = orders.get(orderKey(userId, orderId))
      return order ? stripUser(order) : null
    },

    async saveOrder(userId, order) {
      orders.set(orderKey(userId, order.id), { ...structuredClone(order), _userId: userId })
      return structuredClone(order)
    },

    async listPositions(userId) {
      return [...positions.values()]
        .filter((position) => position._userId === userId)
        .map(stripUser)
    },

    async getPosition(userId, symbol) {
      const position = positions.get(posKey(userId, symbol))
      return position ? stripUser(position) : null
    },

    async savePosition(userId, position) {
      positions.set(posKey(userId, position.symbol), {
        ...structuredClone(position),
        _userId: userId,
      })
      return structuredClone(position)
    },

    async getMarketSync(userId, symbol) {
      const sync = syncs.get(posKey(userId, symbol))
      return sync ? stripUser(sync) : null
    },

    async saveMarketSync(userId, sync) {
      syncs.set(posKey(userId, sync.symbol), { ...structuredClone(sync), _userId: userId })
      return structuredClone(sync)
    },

    async getFill(userId, fillId) {
      const fill = fills.get(`${userId}:${fillId}`)
      return fill ? stripUser(fill) : null
    },

    async listFills(userId, limit = 50) {
      return [...fills.values()]
        .filter((fill) => fill._userId === userId)
        .map(stripUser)
        .sort((a, b) => b.executedAt.localeCompare(a.executedAt))
        .slice(0, limit)
    },

    async listSnapshots() {
      return snapshots.map((row) => structuredClone(row))
    },

    async getSnapshotById(_userId, snapshotId) {
      return snapshots.find((row) => row.id === snapshotId) ?? null
    },

    async saveSnapshot(_userId, snapshot) {
      const existing = snapshots.find((row) => row.id === snapshot.id)
      if (existing) return structuredClone(existing)
      snapshots.push(structuredClone(snapshot))
      return structuredClone(snapshot)
    },

    async listOpenCycles(userId) {
      return [...cycles.values()]
        .filter((cycle) => cycle._userId === userId && cycle.status === 'OPEN')
        .map(stripUser)
    },

    async listClosedCycles(userId) {
      return [...cycles.values()]
        .filter((cycle) => cycle._userId === userId && cycle.status === 'CLOSED')
        .map(stripUser)
    },

    async getOpenCycleForSymbol(userId, symbol) {
      return (
        [...cycles.values()]
          .filter(
            (cycle) =>
              cycle._userId === userId && cycle.status === 'OPEN' && cycle.symbol === symbol,
          )
          .map(stripUser)[0] ?? null
      )
    },

    async saveCycle(userId, cycle) {
      cycles.set(`${userId}:${cycle.id}`, { ...structuredClone(cycle), _userId: userId })
      return structuredClone(cycle)
    },

    async getBracket(userId, bracketId) {
      const bracket = brackets.get(`${userId}:${bracketId}`)
      return bracket ? structuredClone(bracket) : null
    },

    async listBrackets(userId) {
      return [...brackets.entries()]
        .filter(([key]) => key.startsWith(`${userId}:`))
        .map(([, bracket]) => structuredClone(bracket))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    },

    async saveBracket(userId, bracket) {
      brackets.set(`${userId}:${bracket.id}`, structuredClone(bracket))
      return structuredClone(bracket)
    },

    runLedgerTransaction(userId, work) {
      const run = async () => {
        const writes = []
        const result = await work({
          getAccount: () => repository.getAccount(userId),
          getOrder: (orderId) => repository.getOrder(userId, orderId),
          getPosition: (symbol) => repository.getPosition(userId, symbol),
          getBracket: (bracketId) => repository.getBracket(userId, bracketId),
          listOpenOrders: () => repository.listOpenOrders(userId),
          listOpenBrackets: async () =>
            (await repository.listBrackets(userId)).filter((row) => row.status === 'OPEN'),
          getOpenCycle: (symbol) => repository.getOpenCycleForSymbol(userId, symbol),
          saveAccount: (account) => writes.push(() => repository.saveAccount(userId, account)),
          saveOrder: (order) => writes.push(() => repository.saveOrder(userId, order)),
          savePosition: (position) => writes.push(() => repository.savePosition(userId, position)),
          saveBracket: (bracket) => writes.push(() => repository.saveBracket(userId, bracket)),
          saveCycle: (cycle) => writes.push(() => repository.saveCycle(userId, cycle)),
          createFill: (fill) =>
            writes.push(() => {
              const key = `${userId}:${fill.id}`
              if (fills.has(key)) throw new Error('fill already exists')
              fills.set(key, { ...structuredClone(fill), _userId: userId })
            }),
        })
        for (const write of writes) await write()
        return result
      }
      // Serialize like Firestore transactions on the same account document.
      const next = lastTransaction.then(run)
      lastTransaction = next.catch(() => undefined)
      return next
    },

    async commitFillBatch({
      userId,
      account,
      fills: nextFills,
      orders: nextOrders,
      positions: nextPositions,
      cycles: nextCycles,
      syncs: nextSyncs,
      brackets: nextBrackets,
    }) {
      accounts.set(userId, structuredClone(account))
      for (const fill of nextFills) {
        const key = `${userId}:${fill.id}`
        if (fills.has(key)) continue
        fills.set(key, { ...structuredClone(fill), _userId: userId })
      }
      for (const order of nextOrders) {
        orders.set(orderKey(userId, order.id), { ...structuredClone(order), _userId: userId })
      }
      for (const position of nextPositions) {
        positions.set(posKey(userId, position.symbol), {
          ...structuredClone(position),
          _userId: userId,
        })
      }
      for (const cycle of nextCycles) {
        cycles.set(`${userId}:${cycle.id}`, { ...structuredClone(cycle), _userId: userId })
      }
      for (const sync of nextSyncs) {
        syncs.set(posKey(userId, sync.symbol), { ...structuredClone(sync), _userId: userId })
      }
      if (nextBrackets) {
        for (const bracket of nextBrackets) {
          brackets.set(`${userId}:${bracket.id}`, structuredClone(bracket))
        }
      }
    },
  }
  return repository
}

function stripUser(row) {
  const clone = structuredClone(row)
  delete clone._userId
  return clone
}
