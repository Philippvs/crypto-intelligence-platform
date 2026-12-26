/**
 * Moonshot Lab against the Firestore emulator: `pnpm test:emulator`.
 * Not named *.test.js, because `npm test` runs without an emulator.
 */
import assert from 'node:assert/strict'
import test, { after, before, beforeEach } from 'node:test'

import { deleteApp, initializeApp } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'

import { markCoin, refreshAllCoins, saveNote } from './lib/domain/moonshot/coins.js'
import { trackOutcomes } from './lib/domain/moonshot/outcomes.js'
import { requireAdmin } from './lib/domain/moonshot/context.js'
import { createFirestoreMoonshotStore } from './lib/domain/moonshot/store.js'
import { MOONSHOT_TOOLS as TOOL } from './lib/mcp/constants.js'
import {
  ADMIN,
  coinInput,
  connectMcp,
  createTestContext,
  OTHER,
  otherCoinInput,
  searchInput,
  VISITOR,
} from './moonshot.testkit.js'

const HOST = process.env.FIRESTORE_EMULATOR_HOST
const PROJECT = process.env.GCLOUD_PROJECT
assert.ok(HOST && PROJECT, 'Run this file with `pnpm test:emulator`')
const DOCUMENTS = `projects/${PROJECT}/databases/(default)/documents`

/** The emulator accepts unsigned tokens. */
function tokenOf(userId) {
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url')
  return `${encode({ alg: 'none' })}.${encode({
    sub: userId,
    aud: PROJECT,
    iss: `https://securetoken.google.com/${PROJECT}`,
    iat: 0,
    exp: 4_000_000_000,
  })}.`
}

let app
let ctx
let mcp

before(async () => {
  app = initializeApp({ projectId: PROJECT })
  ctx = createTestContext(createFirestoreMoonshotStore()).ctx
  mcp = await connectMcp(ctx)
})

beforeEach(async () => {
  await fetch(`http://${HOST}/emulator/v1/${DOCUMENTS}`, { method: 'DELETE' })
  const users = getFirestore().collection('users')
  await users.doc(ADMIN).set({ role: 'admin' })
  await users.doc(VISITOR).set({ role: 'user' })
})

after(async () => {
  await mcp.close()
  await deleteApp(app)
})

test('coin, note and search are stored in Firestore', async () => {
  const { coin } = await mcp.call(TOOL.saveCoin, coinInput())
  await mcp.call(TOOL.finishSearch, searchInput())
  // Two tabs, one click each: exactly one text wins and nothing is overwritten.
  const results = await Promise.allSettled(
    ['A', 'B'].map((text) => saveNote(ctx, 'app', { coinId: coin.id, text, baseVersion: 0 })),
  )
  assert.deepEqual(results.map(({ status }) => status).sort(), ['fulfilled', 'rejected'])
  const stored = await ctx.store.getCoin(coin.id)
  const notes = await ctx.store.listNotes(coin.id)
  assert.equal(notes.length, 1)
  assert.equal(notes[0].text, stored.note.text)
  assert.equal((await ctx.store.listSearches(5)).length, 1)
  const history = await getFirestore().collection('moonshotScoreHistory').get()
  assert.deepEqual(
    history.docs.map((doc) => [doc.id, doc.data().score.total]),
    [[`${coin.id}_2026-12-26`, coin.score.total]],
  )
})

test('the check of the data is stored and only readable after sign-in', async () => {
  assert.equal(await ctx.store.getDataCheck(), null)
  await mcp.call(TOOL.saveCoin, coinInput())
  await refreshAllCoins(ctx)
  assert.equal((await ctx.store.getDataCheck()).coins, 1)
  const url = `http://${HOST}/v1/${DOCUMENTS}/moonshotChecks/latest`
  const headers = { Authorization: `Bearer ${tokenOf(ADMIN)}` }
  assert.equal((await fetch(url)).status, 403)
  assert.equal((await fetch(url, { headers })).status, 200)
  assert.equal((await fetch(url, { method: 'DELETE', headers })).status, 403)
})

test('outcomes are stored for the server, their summary for the app', async () => {
  await mcp.call(TOOL.saveCoin, coinInput())
  const bitcoin = '0x2260fac5e5542a773aa44fbcfedf7c193bc2c599'
  const { tokens, ctx: lab } = createTestContext(ctx.store)
  tokens[bitcoin] = { market: { priceUsd: 50_000, liquidityUsd: 1_000_000 } }
  assert.equal((await trackOutcomes(lab)).started, 1)
  assert.equal((await trackOutcomes(lab)).started, 0)
  const [{ id }] = await ctx.store.listOutcomes()
  const headers = { Authorization: `Bearer ${tokenOf(ADMIN)}` }
  const statusOf = async (path) =>
    (await fetch(`http://${HOST}/v1/${DOCUMENTS}/${path}`, { headers })).status
  assert.equal(await statusOf('moonshotChecks/outcomes'), 200)
  assert.equal(await statusOf(`moonshotOutcomes/${id}`), 403)
})

test('two calls at the same time cannot list one project twice', async () => {
  const links = coinInput().links
  await Promise.allSettled([
    mcp.call(TOOL.saveCoin, coinInput()),
    mcp.call(TOOL.saveCoin, otherCoinInput({ links })),
  ])
  assert.equal((await ctx.store.listCoins()).length, 1)
})

test('a hidden project is found through its website', async () => {
  const { coin } = await mcp.call(TOOL.saveCoin, coinInput())
  await markCoin(ctx, { coinId: coin.id, mark: 'HIDDEN' })
  const moved = coinInput({ contractAddress: OTHER })
  assert.match(await mcp.callError(TOOL.saveCoin, moved), /FORBIDDEN/)
})

test('only the role admin may change something', async () => {
  await requireAdmin(ctx, ADMIN)
  for (const id of [VISITOR, 'nobody']) {
    await assert.rejects(requireAdmin(ctx, id), { code: 'FORBIDDEN' })
  }
})

test('the security rules allow reading after sign-in and never writing', async () => {
  const { coin } = await mcp.call(TOOL.saveCoin, coinInput())
  const url = `http://${HOST}/v1/${DOCUMENTS}/moonshotCoins/${coin.id}`
  const headers = { Authorization: `Bearer ${tokenOf(ADMIN)}` }
  assert.equal((await fetch(url)).status, 403)
  assert.equal((await fetch(url, { headers })).status, 200)
  const body = JSON.stringify({ fields: { mark: { stringValue: 'FAVORITE' } } })
  assert.equal((await fetch(url, { method: 'PATCH', headers, body })).status, 403)
  assert.equal((await fetch(url, { method: 'DELETE', headers })).status, 403)
  const notes = url.replace(/moonshotCoins.*/, 'moonshotNotes/x')
  assert.equal((await fetch(notes, { method: 'PATCH', headers, body })).status, 403)
})
