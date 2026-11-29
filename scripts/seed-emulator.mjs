import { initializeApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { getFirestore } from 'firebase-admin/firestore'

import { EMULATOR_HOST, EMULATOR_PORTS, PROJECT_ID } from './emulator-ports.mjs'
import { PAPER_COLLECTIONS, PAPER_SEED } from './paper-seed-data.mjs'

process.env.FIREBASE_AUTH_EMULATOR_HOST ??= `${EMULATOR_HOST}:${EMULATOR_PORTS.auth}`
process.env.FIRESTORE_EMULATOR_HOST ??= `${EMULATOR_HOST}:${EMULATOR_PORTS.firestore}`

const DEMO_EMAIL = 'demo@example.com'
const DEMO_PASSWORD = 'password123'

async function deleteCollection(ref) {
  const snap = await ref.get()
  if (snap.empty) return 0
  const batch = ref.firestore.batch()
  for (const doc of snap.docs) {
    batch.delete(doc.ref)
  }
  await batch.commit()
  return snap.size
}

async function wipePaperTradingForUser(firestore, userId) {
  const root = firestore.collection('users').doc(userId)
  let deleted = 0
  for (const name of PAPER_COLLECTIONS) {
    deleted += await deleteCollection(root.collection(name))
  }
  return deleted
}

async function wipeAllPaperTrading(firestore) {
  const users = await firestore.collection('users').get()
  let deleted = 0
  for (const userDoc of users.docs) {
    deleted += await wipePaperTradingForUser(firestore, userDoc.id)
  }
  return deleted
}

async function seedPaperTrading(firestore, userId) {
  const nowIso = '2026-11-26T12:00:00.000Z'
  const root = firestore.collection('users').doc(userId)
  const seed = PAPER_SEED

  await root.collection('exchanges').doc(seed.exchangeId).set({
    label: 'Paper',
    venue: 'paper',
    mode: 'simulated',
    quoteCurrency: 'USDT',
    createdAt: nowIso,
  })

  await root
    .collection('paperAccounts')
    .doc(seed.accountId)
    .set({
      id: seed.accountId,
      name: 'Paper Trading',
      currency: 'USDT',
      initialCapital: '10000',
      availableCash: seed.availableCash,
      reservedCash: seed.reservedCash,
      feeRate: '0.001',
      allowedPairs: ['BTC/USDT', 'ETH/USDT', 'XRP/USDT', 'SOL/USDT'],
      marketDataExchange: 'binance',
      status: 'ACTIVE',
      refreshLock: null,
      lastSuccessfulRefreshAt: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    })

  await root.collection('paperOrders').doc(seed.openOrderId).set({
    id: seed.openOrderId,
    symbol: seed.openOrderSymbol,
    side: 'BUY',
    type: 'LIMIT',
    limitPrice: seed.openOrderPrice,
    quantity: seed.openOrderQty,
    status: 'OPEN',
    reservedCash: seed.reservedCash,
    createdAt: nowIso,
  })

  await root.collection('paperOrders').doc(seed.filledOrderId).set({
    id: seed.filledOrderId,
    symbol: seed.positionSymbol,
    side: 'BUY',
    type: 'LIMIT',
    limitPrice: seed.filledPrice,
    quantity: seed.filledQty,
    status: 'FILLED',
    filledAt: nowIso,
    fillId: seed.fillId,
    createdAt: nowIso,
  })

  await root.collection('paperFills').doc(seed.fillId).set({
    id: seed.fillId,
    orderId: seed.filledOrderId,
    symbol: seed.positionSymbol,
    side: 'BUY',
    price: seed.filledPrice,
    quantity: seed.filledQty,
    notional: '1500',
    fee: '1.5',
    candleTimestamp: nowIso,
    executedAt: nowIso,
    executionModel: 'CONSERVATIVE',
    refreshId: 'seed-refresh',
  })

  await root.collection('paperPositions').doc('ETH_USDT').set({
    symbol: seed.positionSymbol,
    quantity: seed.positionQty,
    reservedQuantity: '0',
    averageEntryPrice: seed.filledPrice,
    currentPrice: seed.filledPrice,
    marketValue: '1500',
    realizedPnl: '0',
    unrealizedPnl: '0',
    priceUpdatedAt: nowIso,
    valuationStale: false,
    updatedAt: nowIso,
  })

  await root.collection('paperSnapshots').doc(seed.snapshotId).set({
    id: seed.snapshotId,
    refreshId: null,
    timestamp: nowIso,
    cash: seed.availableCash,
    reservedCash: seed.reservedCash,
    investedValue: '1500',
    portfolioValue: '10450.6',
    realizedPnl: '0',
    unrealizedPnl: '0',
    totalPnl: '450.6',
    totalReturnPercentage: '4.506',
  })
}

async function main() {
  initializeApp({ projectId: PROJECT_ID })
  const auth = getAuth()
  const firestore = getFirestore()

  let user
  try {
    user = await auth.getUserByEmail(DEMO_EMAIL)
  } catch {
    user = await auth.createUser({
      email: DEMO_EMAIL,
      password: DEMO_PASSWORD,
      displayName: 'Demo User',
      emailVerified: true,
    })
  }

  await firestore.collection('users').doc(user.uid).set(
    {
      email: DEMO_EMAIL,
      displayName: 'Demo User',
      role: 'user',
      createdAt: new Date().toISOString(),
    },
    { merge: true },
  )

  const wiped = await wipeAllPaperTrading(firestore)
  console.log(`[seed] Cleared ${wiped} paper-trading document(s)`)

  await seedPaperTrading(firestore, user.uid)
  console.log(`[seed] Demo account ready: ${DEMO_EMAIL} / ${DEMO_PASSWORD}`)
  console.log(
    `[seed] Paper ledger seeded: open ${PAPER_SEED.openOrderSymbol} @ ${PAPER_SEED.openOrderPrice}, position ${PAPER_SEED.positionQty} ${PAPER_SEED.positionSymbol}`,
  )
}

main().catch((error) => {
  console.error('[seed] Failed:', error)
  process.exit(1)
})
