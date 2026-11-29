import assert from 'node:assert/strict'
import test from 'node:test'

import {
  deriveProtectionStatus,
  measureProtectionCover,
} from './lib/domain/paperTrading/protection.js'

function baseBracket(overrides = {}) {
  return {
    filledBase: '0',
    exitedBase: '0',
    processedFilledBase: '0',
    protectedBase: '0',
    unprotectedBase: '0',
    protectionFailureReason: null,
    takeProfits: [
      { activatedQty: '0', filledQty: '0', workingOrderId: 'tp-1' },
      { activatedQty: '0', filledQty: '0', workingOrderId: 'tp-2' },
    ],
    stop: { activatedQty: '0', filledQty: '0', workingOrderId: 'stop-1' },
    ...overrides,
  }
}

function healthyOrders(remaining, tpEach) {
  return [
    {
      id: 'stop-1',
      status: 'OPEN',
      quantity: remaining,
      reservedQuantity: remaining,
      role: 'STOP',
    },
    {
      id: 'tp-1',
      status: 'OPEN',
      quantity: tpEach,
      reservedQuantity: '0',
      role: 'TAKE_PROFIT',
    },
    {
      id: 'tp-2',
      status: 'OPEN',
      quantity: tpEach,
      reservedQuantity: '0',
      role: 'TAKE_PROFIT',
    },
  ]
}

test('measureProtectionCover — protectedBase is remaining, not SL+TP sum', () => {
  const remaining = '0.00075'
  const bracket = baseBracket({
    filledBase: '0.001',
    exitedBase: '0.00025',
    processedFilledBase: '0.001',
    stop: { activatedQty: '0.001', filledQty: '0.00025', workingOrderId: 'stop-1' },
    takeProfits: [
      { activatedQty: '0.0005', filledQty: '0.000125', workingOrderId: 'tp-1' },
      { activatedQty: '0.0005', filledQty: '0.000125', workingOrderId: 'tp-2' },
    ],
  })
  const cover = measureProtectionCover(bracket, healthyOrders(remaining, '0.000375'))
  assert.equal(cover.remainingBase, remaining)
  assert.equal(cover.slCover, remaining)
  assert.equal(cover.tpCover, remaining)
  assert.equal(cover.protectedBase, remaining)
  assert.equal(cover.unprotectedBase, '0')
  assert.notEqual(cover.protectedBase, '0.0015')
})

test('deriveProtectionStatus — EXIT_COMPLETED beats historical failure', () => {
  const bracket = baseBracket({
    filledBase: '1',
    exitedBase: '1',
    processedFilledBase: '1',
    protectedBase: '0',
    unprotectedBase: '0',
    protectionFailureReason: null,
  })
  const status = deriveProtectionStatus(bracket, [], {
    unresolvedFailureReason: null,
    hadFailureHistory: true,
  })
  assert.equal(status, 'EXIT_COMPLETED')
})

test('deriveProtectionStatus — PROTECTION_FAILED when remaining and unresolved failure', () => {
  const bracket = baseBracket({
    filledBase: '1',
    exitedBase: '0',
    processedFilledBase: '1',
    protectedBase: '0',
    unprotectedBase: '1',
    protectionFailureReason: 'missing_working_exit_order',
  })
  assert.equal(
    deriveProtectionStatus(bracket, [], {
      unresolvedFailureReason: 'missing_working_exit_order',
    }),
    'PROTECTION_FAILED',
  )
})

test('deriveProtectionStatus — never PROTECTED when unprotectedBase > 0', () => {
  const bracket = baseBracket({
    filledBase: '1',
    exitedBase: '0',
    processedFilledBase: '1',
    protectionFailureReason: null,
    stop: { activatedQty: '1', filledQty: '0', workingOrderId: 'stop-1' },
    takeProfits: [
      { activatedQty: '0.5', filledQty: '0', workingOrderId: 'tp-1' },
      { activatedQty: '0.5', filledQty: '0', workingOrderId: 'tp-2' },
    ],
  })
  // SL only covers 0.4 of remaining 1 → partial
  const orders = [
    {
      id: 'stop-1',
      status: 'OPEN',
      quantity: '0.4',
      reservedQuantity: '0.4',
      role: 'STOP',
    },
    { id: 'tp-1', status: 'OPEN', quantity: '0.5', reservedQuantity: '0', role: 'TAKE_PROFIT' },
    { id: 'tp-2', status: 'OPEN', quantity: '0.5', reservedQuantity: '0', role: 'TAKE_PROFIT' },
  ]
  const status = deriveProtectionStatus(bracket, orders, {
    unresolvedFailureReason: null,
  })
  assert.notEqual(status, 'PROTECTED')
  assert.equal(status, 'PARTIALLY_PROTECTED')
})

test('deriveProtectionStatus — NOT_FILLED when no fills', () => {
  assert.equal(deriveProtectionStatus(baseBracket(), [], {}), 'NOT_FILLED')
})
