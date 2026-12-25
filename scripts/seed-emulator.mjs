import { initializeApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { getFirestore } from 'firebase-admin/firestore'

import { EMULATOR_HOST, EMULATOR_PORTS, PROJECT_ID } from './emulator-ports.mjs'
import {
  DEMO_OKX_SEED,
  OTHER_PAPER_SEED,
  PAPER_COLLECTIONS,
  PAPER_SEED,
} from './paper-seed-data.mjs'

process.env.FIREBASE_AUTH_EMULATOR_HOST ??= `${EMULATOR_HOST}:${EMULATOR_PORTS.auth}`
process.env.FIRESTORE_EMULATOR_HOST ??= `${EMULATOR_HOST}:${EMULATOR_PORTS.firestore}`

const DEMO_EMAIL = 'demo@example.com'
const DEMO_PASSWORD = 'password123'
const OTHER_EMAIL = 'other@example.com'
const OTHER_PASSWORD = 'password123'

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
  deleted += await deleteCollection(root.collection('exchanges'))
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

async function seedPaperTrading(firestore, userId, seed) {
  const nowIso = '2026-11-26T12:00:00.000Z'
  const root = firestore.collection('users').doc(userId)

  await root.collection('exchanges').doc(seed.exchangeId).set({
    label: seed.exchangeLabel,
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
    exchangeId: seed.exchangeId,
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
    exchangeId: seed.exchangeId,
    filledAt: nowIso,
    fillId: seed.fillId,
    createdAt: nowIso,
  })

  const notional = String(Number(seed.filledPrice) * Number(seed.filledQty))
  const fee = String(Number(notional) * 0.001)

  await root.collection('paperFills').doc(seed.fillId).set({
    id: seed.fillId,
    orderId: seed.filledOrderId,
    symbol: seed.positionSymbol,
    side: 'BUY',
    price: seed.filledPrice,
    quantity: seed.filledQty,
    notional,
    fee,
    candleTimestamp: nowIso,
    executedAt: nowIso,
    executionModel: 'CONSERVATIVE',
    refreshId: 'seed-refresh',
    exchangeId: seed.exchangeId,
  })

  const marketValue = String(Number(seed.filledPrice) * Number(seed.positionQty))

  await root.collection('paperPositions').doc(seed.positionSymbol.replace('/', '_')).set({
    symbol: seed.positionSymbol,
    quantity: seed.positionQty,
    reservedQuantity: '0',
    averageEntryPrice: seed.filledPrice,
    currentPrice: seed.filledPrice,
    marketValue,
    realizedPnl: '0',
    unrealizedPnl: '0',
    priceUpdatedAt: nowIso,
    valuationStale: false,
    updatedAt: nowIso,
  })

  await root
    .collection('paperSnapshots')
    .doc(seed.snapshotId)
    .set({
      id: seed.snapshotId,
      refreshId: null,
      timestamp: nowIso,
      cash: seed.availableCash,
      reservedCash: seed.reservedCash,
      investedValue: marketValue,
      portfolioValue: String(
        Number(seed.availableCash) + Number(seed.reservedCash) + Number(marketValue),
      ),
      realizedPnl: '0',
      unrealizedPnl: '0',
      totalPnl: '0',
      totalReturnPercentage: '0',
    })
}

async function ensureUser(auth, firestore, { email, password, displayName, role }) {
  let user
  try {
    user = await auth.getUserByEmail(email)
  } catch {
    user = await auth.createUser({
      email,
      password,
      displayName,
      emailVerified: true,
    })
  }

  await firestore.collection('users').doc(user.uid).set(
    {
      email,
      displayName,
      role,
      createdAt: new Date().toISOString(),
    },
    { merge: true },
  )

  return user
}

async function main() {
  initializeApp({ projectId: PROJECT_ID })
  const auth = getAuth()
  const firestore = getFirestore()

  const demoUser = await ensureUser(auth, firestore, {
    email: DEMO_EMAIL,
    password: DEMO_PASSWORD,
    displayName: 'Demo User',
    // May decide in Moonshot Lab.
    role: 'admin',
  })
  const otherUser = await ensureUser(auth, firestore, {
    email: OTHER_EMAIL,
    password: OTHER_PASSWORD,
    displayName: 'Other User',
    role: 'user',
  })

  const wiped = await wipeAllPaperTrading(firestore)
  console.log(`[seed] Cleared ${wiped} paper-trading / exchange document(s)`)

  await seedPaperTrading(firestore, demoUser.uid, PAPER_SEED)
  await firestore
    .collection('users')
    .doc(demoUser.uid)
    .collection('exchanges')
    .doc(DEMO_OKX_SEED.exchangeId)
    .set({
      label: DEMO_OKX_SEED.exchangeLabel,
      venue: 'okx',
      mode: 'preview',
      quoteCurrency: 'USDT',
      createdAt: '2026-11-26T12:00:00.000Z',
    })
  await seedPaperTrading(firestore, otherUser.uid, OTHER_PAPER_SEED)

  console.log(`[seed] Demo account ready: ${DEMO_EMAIL} / ${DEMO_PASSWORD}`)
  console.log(`[seed] Other account ready: ${OTHER_EMAIL} / ${OTHER_PASSWORD}`)
  console.log(
    `[seed] Demo paper: open ${PAPER_SEED.openOrderSymbol} @ ${PAPER_SEED.openOrderPrice}, position ${PAPER_SEED.positionQty} ${PAPER_SEED.positionSymbol}`,
  )
  console.log(`[seed] Demo OKX preview: ${DEMO_OKX_SEED.exchangeLabel}`)
  console.log(
    `[seed] Other paper: open ${OTHER_PAPER_SEED.openOrderSymbol} @ ${OTHER_PAPER_SEED.openOrderPrice}, cash ${OTHER_PAPER_SEED.availableCash}`,
  )
}

main().catch((error) => {
  console.error('[seed] Failed:', error)
  process.exit(1)
})
