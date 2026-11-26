import assert from 'node:assert/strict'
import test from 'node:test'

import {
  moneyAdd,
  moneyCmp,
  moneyDiv,
  moneyIsPositive,
  moneyIsZero,
  moneyMul,
  moneySub,
  toMoneyString,
} from './lib/domain/paperTrading/money.js'

test('moneyAdd sums decimal strings without float drift', () => {
  assert.equal(moneyAdd('0.1', '0.2'), '0.3')
  assert.equal(moneyAdd('10000', '0.001'), '10000.001')
})

test('moneySub and moneyMul preserve exact decimals', () => {
  assert.equal(moneySub('10000', '200.5'), '9799.5')
  assert.equal(moneyMul('2.00', '100'), '200')
  assert.equal(moneyMul('200', '0.001'), '0.2')
})

test('moneyDiv and moneyCmp', () => {
  assert.equal(moneyDiv('100', '8'), '12.5')
  assert.equal(moneyCmp('1.00', '1'), 0)
  assert.ok(moneyCmp('2', '1') > 0)
  assert.ok(moneyCmp('1', '2') < 0)
})

test('moneyIsZero and moneyIsPositive', () => {
  assert.equal(moneyIsZero('0'), true)
  assert.equal(moneyIsZero('0.0'), true)
  assert.equal(moneyIsPositive('0.01'), true)
  assert.equal(moneyIsPositive('0'), false)
  assert.equal(moneyIsPositive('-1'), false)
})

test('toMoneyString normalizes Decimal values to strings', () => {
  assert.equal(toMoneyString('2.5000'), '2.5')
  assert.equal(toMoneyString(0), '0')
})
