#!/usr/bin/env node
/**
 * Two-step Telegram User API login (works without an interactive TTY).
 *
 * Step 1 — send code:
 *   TELEGRAM_API_ID=… TELEGRAM_API_HASH=… TELEGRAM_PHONE=+49… \
 *     node scripts/telegram-login.mjs
 *
 * Step 2 — finish with the code from Telegram/SMS:
 *   TELEGRAM_API_ID=… TELEGRAM_API_HASH=… TELEGRAM_CODE=12345 \
 *     node scripts/telegram-login.mjs
 *   (optional) TELEGRAM_2FA_PASSWORD=… if 2FA is enabled
 *
 * Then: firebase functions:secrets:set TELEGRAM_SESSION
 */

import { readFileSync, writeFileSync, unlinkSync, existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { Api, TelegramClient } from 'telegram'
import { StringSession } from 'telegram/sessions/index.js'
import { computeCheck } from 'telegram/Password.js'

const __dirname = dirname(fileURLToPath(import.meta.url))
const STATE_PATH = join(__dirname, '.telegram-login-state.json')

const apiId = Number(process.env.TELEGRAM_API_ID ?? '')
const apiHash = (process.env.TELEGRAM_API_HASH ?? '').trim()
const phone = (process.env.TELEGRAM_PHONE ?? '').trim()
const code = (process.env.TELEGRAM_CODE ?? '').trim()
const twoFa = (process.env.TELEGRAM_2FA_PASSWORD ?? '').trim()

if (!Number.isFinite(apiId) || apiId <= 0 || apiHash.length === 0) {
  console.error('Set TELEGRAM_API_ID and TELEGRAM_API_HASH first.')
  process.exit(1)
}

function loadState() {
  if (!existsSync(STATE_PATH)) return null
  return JSON.parse(readFileSync(STATE_PATH, 'utf8'))
}

function saveState(state) {
  writeFileSync(STATE_PATH, JSON.stringify(state, null, 2), 'utf8')
}

function clearState() {
  if (existsSync(STATE_PATH)) unlinkSync(STATE_PATH)
}

async function sendLoginCode() {
  if (phone.length === 0) {
    console.error('Step 1 needs TELEGRAM_PHONE=+49… (international format).')
    process.exit(1)
  }

  const client = new TelegramClient(new StringSession(''), apiId, apiHash, {
    connectionRetries: 5,
  })
  await client.connect()
  try {
    const result = await client.invoke(
      new Api.auth.SendCode({
        phoneNumber: phone,
        apiId,
        apiHash,
        settings: new Api.CodeSettings({}),
      }),
    )
    saveState({
      phone,
      phoneCodeHash: result.phoneCodeHash,
      session: client.session.save(),
    })
    console.log('Code sent to Telegram / SMS for', phone)
    console.log('Re-run with TELEGRAM_CODE=… (and TELEGRAM_2FA_PASSWORD=… if needed).')
  } finally {
    await client.disconnect()
  }
}

async function completeLogin() {
  const state = loadState()
  if (state === null) {
    console.error('No pending login. Run step 1 with TELEGRAM_PHONE first.')
    process.exit(1)
  }
  if (code.length === 0) {
    console.error('Step 2 needs TELEGRAM_CODE=…')
    process.exit(1)
  }

  const client = new TelegramClient(new StringSession(state.session), apiId, apiHash, {
    connectionRetries: 5,
  })
  await client.connect()
  try {
    try {
      await client.invoke(
        new Api.auth.SignIn({
          phoneNumber: state.phone,
          phoneCodeHash: state.phoneCodeHash,
          phoneCode: code,
        }),
      )
    } catch (error) {
      if (error?.errorMessage === 'SESSION_PASSWORD_NEEDED') {
        if (twoFa.length === 0) {
          console.error('2FA enabled. Re-run with TELEGRAM_2FA_PASSWORD=…')
          process.exit(1)
        }
        const password = await client.invoke(new Api.account.GetPassword())
        const check = await computeCheck(password, twoFa)
        await client.invoke(new Api.auth.CheckPassword({ password: check }))
      } else {
        throw error
      }
    }

    const saved = client.session.save()
    clearState()
    console.log('\nAuthorized. Store this as TELEGRAM_SESSION (one line):\n')
    console.log(saved)
    console.log(
      '\nThen: firebase functions:secrets:set TELEGRAM_SESSION && firebase deploy --only functions:mcp',
    )
  } finally {
    await client.disconnect()
  }
}

if (code.length > 0) {
  await completeLogin()
} else {
  await sendLoginCode()
}
