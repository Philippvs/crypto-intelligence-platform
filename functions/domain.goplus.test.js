import assert from 'node:assert/strict'
import test from 'node:test'

import { createGoPlusClient } from './lib/domain/goplus/client.js'
import { createGoPlusService } from './lib/domain/goplus/service.js'

const TOKEN = '0xa87EE81b2C0Bc659307ca2D9ffdC38514DD85263'
const SOL = 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN'
const NOW = '2026-12-26T12:00:00.000Z'
const ZERO = '0x0000000000000000000000000000000000000000'

const CLEAN_EVM = {
  token_name: 'Acme',
  token_symbol: 'ACME',
  is_honeypot: '0',
  cannot_buy: '0',
  cannot_sell_all: '0',
  is_open_source: '1',
  hidden_owner: '0',
  can_take_back_ownership: '0',
  owner_change_balance: '0',
  selfdestruct: '0',
  honeypot_with_same_creator: '0',
  is_proxy: '0',
  is_mintable: '0',
  transfer_pausable: '0',
  is_blacklisted: '0',
  is_whitelisted: '0',
  slippage_modifiable: '0',
  personal_slippage_modifiable: '0',
  is_anti_whale: '0',
  anti_whale_modifiable: '0',
  trading_cooldown: '0',
  external_call: '0',
  buy_tax: '0',
  sell_tax: '0.05',
  transfer_tax: '',
  owner_address: ZERO,
  creator_percent: '0.4',
  holder_count: '2059',
  holders: [
    { address: '0xA1', tag: 'UniswapV3', percent: '0.2066', is_contract: 1, is_locked: 0 },
    { address: '0x2', tag: '', percent: '0.1', is_contract: 0, is_locked: 1 },
  ],
}
const off = { status: '0', authority: [] }
const on = { status: '1', authority: [{ address: 'x', malicious_address: 0 }] }
const CLEAN_SOLANA = {
  metadata: { name: 'Jupiter', symbol: 'JUP' },
  non_transferable: '0',
  default_account_state: '1',
  balance_mutable_authority: off,
  closable: off,
  freezable: off,
  mintable: off,
  metadata_mutable: off,
  default_account_state_upgradable: off,
  transfer_fee_upgradable: off,
  transfer_hook_upgradable: off,
  holder_count: '824487',
  holders: [{ account: 'abc', tag: '', percent: '0.2478', is_locked: 0 }],
  trusted_token: 1,
}

function setup(body, status = 200) {
  const urls = []
  const service = createGoPlusService({
    now: () => new Date(NOW),
    client: createGoPlusClient(
      async (url) => {
        urls.push(String(url))
        return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status })
      },
      async () => {},
    ),
  })
  return { service, urls }
}
const answer = (fields, code = 1) => ({ code, message: 'OK', result: { any: fields } })
const checkEvm = async (fields, code) =>
  (await setup(answer(fields, code)).service.checkToken({ chain: 'base', contractAddress: TOKEN }))
    .token
const ids = (findings) => findings.map((finding) => finding.check)

test('a clean EVM token has no findings, and shares become percent', async () => {
  const { service, urls } = setup(answer(CLEAN_EVM))
  const result = await service.checkToken({ chain: 'Base', contractAddress: TOKEN })
  assert.deepEqual(urls, [
    `https://api.gopluslabs.io/api/v1/token_security/8453?contract_addresses=${TOKEN.toLowerCase()}`,
  ])
  assert.deepEqual(result, {
    source: 'Powered by GoPlus Security',
    asOf: NOW,
    found: true,
    isPartial: false,
    token: {
      chain: 'base',
      contractAddress: TOKEN.toLowerCase(),
      name: 'Acme',
      symbol: 'ACME',
      critical: [],
      warnings: [],
      unknownChecks: [],
      buyTaxPercent: 0,
      sellTaxPercent: 5,
      transferTaxPercent: null,
      owner: { status: 'NONE', address: null },
      creatorPercent: 40,
      holderCount: 2059,
      topHoldersPercent: 30.66,
      topHolders: [
        {
          address: '0xA1',
          tag: 'UniswapV3',
          percent: 20.66,
          isContract: true,
          isLocked: false,
          isPool: false,
        },
        {
          address: '0x2',
          tag: null,
          percent: 10,
          isContract: false,
          isLocked: true,
          isPool: false,
        },
      ],
      isOnTrustList: false,
      centralizedExchanges: [],
      notes: [],
    },
  })
})

test('risks are sorted into critical findings and warnings', async () => {
  const token = await checkEvm({
    ...CLEAN_EVM,
    is_honeypot: '1',
    is_open_source: '0',
    honeypot_with_same_creator: '3',
    fake_token: { value: 1, true_token_address: '0x9' },
    is_true_token: '0',
    is_mintable: '1',
    owner_address: '0xabc',
    note: 'Owner is a multisig',
  })
  assert.deepEqual(ids(token.critical), [
    'is_honeypot',
    'is_open_source',
    'is_true_token',
    'fake_token',
  ])
  // Many honest tokens share a public deployer with bad ones, so this alone excludes nothing.
  assert.deepEqual(ids(token.warnings), ['honeypot_with_same_creator', 'is_mintable'])
  assert.deepEqual(token.owner, { status: 'ACTIVE', address: '0xabc' })
  assert.deepEqual(token.notes, ['Owner is a multisig'])
})

test('checks without a result are unknown, not passed', async () => {
  const token = await checkEvm({
    is_proxy: '1',
    is_honeypot: '0',
    is_open_source: '1',
    buy_tax: '',
  })
  assert.deepEqual(ids(token.warnings), ['is_proxy'])
  assert.ok(token.unknownChecks.includes('hidden_owner'))
  assert.ok(token.unknownChecks.includes('is_mintable'))
  assert.ok(!token.unknownChecks.includes('is_honeypot'))
  assert.ok(!token.unknownChecks.includes('is_airdrop_scam'))
  assert.equal(token.buyTaxPercent, null)
  assert.equal(token.owner.status, 'UNKNOWN')
  assert.equal(token.holderCount, null)
  assert.equal(token.topHoldersPercent, null)
})

test('a clean contract with hardly any holders still gets a warning', async () => {
  const token = await checkEvm({ ...CLEAN_EVM, holder_count: '2' })
  assert.deepEqual(ids(token.warnings), ['few_holders'])
  assert.match(token.warnings[0].meaning, /Only 2 holders/)
})

test('rights of the official bridge are a warning, those of any other owner are critical', async () => {
  const bridge = '0x4200000000000000000000000000000000000010'
  const fields = { ...CLEAN_EVM, owner_change_balance: '1', owner_address: bridge }
  const bridged = await checkEvm(fields)
  assert.deepEqual(bridged.owner, { status: 'BRIDGE', address: bridge })
  assert.deepEqual(bridged.critical, [])
  assert.deepEqual(ids(bridged.warnings), ['owner_change_balance'])
  assert.match(bridged.warnings[0].meaning, /official bridge/)

  assert.deepEqual(ids((await checkEvm({ ...fields, owner_address: '0xabc' })).critical), [
    'owner_change_balance',
  ])
  const { service } = setup(answer(fields))
  const elsewhere = await service.checkToken({ chain: 'ethereum', contractAddress: TOKEN })
  assert.equal(elsewhere.token.owner.status, 'ACTIVE')
  assert.deepEqual(ids(elsewhere.token.critical), ['owner_change_balance'])
})

test('Solana has its own checks', async () => {
  const check = async (fields) => {
    const { service, urls } = setup(answer(fields))
    const { token } = await service.checkToken({ chain: 'sol', contractAddress: SOL })
    assert.match(urls[0], /\/api\/v1\/solana\/token_security\?contract_addresses=JUPyiw/)
    return token
  }
  const clean = await check(CLEAN_SOLANA)
  assert.equal(clean.name, 'Jupiter')
  assert.equal(clean.isOnTrustList, true)
  assert.deepEqual([clean.critical, clean.warnings, clean.unknownChecks], [[], [], []])
  assert.deepEqual(clean.topHolders, [
    { address: 'abc', tag: null, percent: 24.78, isContract: null, isLocked: false, isPool: false },
  ])
  const risky = await check({
    ...CLEAN_SOLANA,
    default_account_state: '2',
    balance_mutable_authority: on,
    freezable: on,
  })
  assert.deepEqual(ids(risky.critical), ['default_account_state', 'balance_mutable_authority'])
  assert.deepEqual(ids(risky.warnings), ['freezable'])
})

test('Sui counts the values 1 and 2 as available', async () => {
  const value = (raw) => ({ value: raw, cap_owner: '' })
  const { service, urls } = setup(
    answer({
      name: 'Kui',
      symbol: 'KUI',
      mintable: value('1'),
      blacklist: value('2'),
      contract_upgradeable: value('0'),
      metadata_modifiable: value('0'),
      holder_count: 500,
      holders: [{ address: '0x5', tag: null, percent: '0.5' }],
    }),
  )
  const { token } = await service.checkToken({ chain: 'sui', contractAddress: '0x5::kui::KUI' })
  assert.match(urls[0], /\/api\/v1\/sui\/token_security\?/)
  assert.equal(token.symbol, 'KUI')
  assert.deepEqual(ids(token.warnings), ['mintable', 'blacklist'])
  assert.equal(token.topHoldersPercent, 50)
})

test('an unknown token is an answer, a partial one is marked', async () => {
  const input = { chain: 'base', contractAddress: TOKEN }
  for (const body of [
    { code: 1, message: 'OK', result: {} },
    { code: 7012, message: 'Not fungible spl token address', result: null },
  ]) {
    const result = await setup(body).service.checkToken(input)
    assert.equal(result.found, false)
    assert.equal(result.token, null)
  }
  const partial = await setup(answer(CLEAN_EVM, 2)).service.checkToken(input)
  assert.equal(partial.isPartial, true)
  assert.equal(partial.token.symbol, 'ACME')
})

test('unsupported chains and wrong addresses are refused before any request', async () => {
  const { service, urls } = setup(answer(CLEAN_EVM))
  await assert.rejects(
    () => service.checkToken({ chain: 'near', contractAddress: 'token.near' }),
    /cannot check tokens on near\. Supported: ethereum/,
  )
  await assert.rejects(
    () => service.checkToken({ chain: 'base', contractAddress: 'nope' }),
    /not a valid contract address/,
  )
  assert.equal(urls.length, 0)
})

test('failures give a clear message', async () => {
  const input = { chain: 'base', contractAddress: TOKEN }
  const cases = [
    [['x', 503], /answered with status 503/],
    [['<html>'], /unexpected answer/],
    [
      [{ code: 4029, message: 'too many requests', result: null }],
      /too many requests. Wait one minute/,
    ],
    [[answer({ holders: 'x' })], /unexpected answer/],
  ]
  for (const [args, expected] of cases) {
    await assert.rejects(() => setup(...args).service.checkToken(input), expected)
  }
  const offline = createGoPlusService({
    client: createGoPlusClient(async () => Promise.reject(new TypeError('x'))),
  })
  await assert.rejects(() => offline.checkToken(input), /could not be reached/)
})

test('a partly readable contract still gives holders and pools', async () => {
  // Real answer for tokens that are built into Base: code 3, message OK, no contract checks.
  const { service } = setup({
    code: 3,
    message: 'OK',
    result: {
      [TOKEN.toLowerCase()]: {
        buy_tax: '0',
        holders: CLEAN_EVM.holders,
        dex: [{ pair: '0xa1', pool_manager: null }],
      },
    },
  })
  const { isPartial, token } = await service.checkToken({ chain: 'base', contractAddress: TOKEN })
  assert.equal(isPartial, true)
  assert.ok(token.unknownChecks.length > 10)
  assert.deepEqual(
    token.topHolders.map(({ isPool }) => isPool),
    [true, false],
  )
})

test('too many requests are repeated after a pause', async () => {
  const busy = { code: 4029, message: 'too many requests' }
  const good = { code: 1, message: 'OK', result: { [TOKEN.toLowerCase()]: CLEAN_EVM } }
  const run = async (...answers) => {
    const waits = []
    const client = createGoPlusClient(
      async () => new Response(JSON.stringify(answers.shift())),
      async (ms) => waits.push(ms),
    )
    const input = { chain: 'base', contractAddress: TOKEN }
    return { waits, result: await createGoPlusService({ client }).checkToken(input) }
  }
  const { waits, result } = await run(busy, busy, good)
  assert.equal(result.found, true)
  assert.deepEqual(waits, [2_000, 6_000])
  await assert.rejects(run(busy, busy, busy), /too many requests. Wait one minute/)
})
