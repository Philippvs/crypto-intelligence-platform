import assert from 'node:assert/strict'
import test from 'node:test'

import { extractBearerToken, isAuthorizedBearer } from './lib/mcp/auth.js'

test('extractBearerToken reads a Bearer token', () => {
  assert.equal(extractBearerToken('Bearer secret-value'), 'secret-value')
})

test('extractBearerToken rejects missing or malformed headers', () => {
  assert.equal(extractBearerToken(undefined), null)
  assert.equal(extractBearerToken(''), null)
  assert.equal(extractBearerToken('Basic abc'), null)
  assert.equal(extractBearerToken('Bearer'), null)
})

test('isAuthorizedBearer accepts the expected token', () => {
  assert.equal(isAuthorizedBearer('Bearer correct-token', 'correct-token'), true)
})

test('isAuthorizedBearer rejects missing, wrong, or empty expected tokens', () => {
  assert.equal(isAuthorizedBearer(undefined, 'correct-token'), false)
  assert.equal(isAuthorizedBearer('Bearer wrong-token', 'correct-token'), false)
  assert.equal(isAuthorizedBearer('Bearer correct-token', ''), false)
})

test('isAuthorizedBearer does not echo the token in thrown errors', () => {
  assert.doesNotThrow(() => {
    isAuthorizedBearer('Bearer correct-token', 'other-token')
  })
})
