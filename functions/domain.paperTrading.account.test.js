import assert from 'node:assert/strict'
import test from 'node:test'

import {
  PAPER_ACCOUNT_ID,
  PAPER_DEFAULT_CURRENCY,
  PAPER_DEFAULT_FEE_RATE,
  PAPER_INITIAL_CAPITAL,
} from './lib/domain/paperTrading/schema.js'
import { createPaperTradingService } from './lib/domain/paperTrading/service.js'
import { createMemoryPaperRepository, tradableMarket } from './domain.paperTrading.memoryRepo.js'

test('ensureAccount creates 10000 USDT account and initial snapshot once', async () => {
  const repository = createMemoryPaperRepository()
  const service = createPaperTradingService({
    marketData: tradableMarket,
    repository,
    now: () => new Date('2026-11-26T12:00:00.000Z'),
  })

  const first = await service.ensureAccount('user-1')
  assert.equal(first.created, true)
  assert.equal(first.account.id, PAPER_ACCOUNT_ID)
  assert.equal(first.account.currency, PAPER_DEFAULT_CURRENCY)
  assert.equal(first.account.initialCapital, PAPER_INITIAL_CAPITAL)
  assert.equal(first.account.availableCash, PAPER_INITIAL_CAPITAL)
  assert.equal(first.account.reservedCash, '0')
  assert.equal(first.account.feeRate, PAPER_DEFAULT_FEE_RATE)
  assert.equal(repository.snapshots.length, 1)
  assert.equal(repository.snapshots[0].portfolioValue, PAPER_INITIAL_CAPITAL)

  const second = await service.ensureAccount('user-1')
  assert.equal(second.created, false)
  assert.equal(repository.accounts.size, 1)
  assert.equal(repository.snapshots.length, 1)
})

test('ensureAccount is idempotent under concurrent create race', async () => {
  const repository = createMemoryPaperRepository()
  let creates = 0
  const original = repository.createAccountIfAbsent.bind(repository)
  repository.createAccountIfAbsent = async (userId, account, snapshot) => {
    creates += 1
    if (creates === 1) {
      // Simulate another writer winning the race.
      repository.accounts.set(userId, { ...account, availableCash: PAPER_INITIAL_CAPITAL })
      return { account: repository.accounts.get(userId), created: false }
    }
    return original(userId, account, snapshot)
  }

  const service = createPaperTradingService({
    marketData: tradableMarket,
    repository,
    now: () => new Date('2026-11-26T12:00:00.000Z'),
  })

  // First getAccount returns null, then createAccountIfAbsent reports not created.
  const result = await service.ensureAccount('user-1')
  assert.equal(result.created, false)
  assert.equal(result.account.availableCash, PAPER_INITIAL_CAPITAL)
})
