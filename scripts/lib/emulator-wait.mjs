import { createConnection } from 'node:net'

import { EMULATOR_HOST, EMULATOR_PORTS, FUNCTIONS_REGION, PROJECT_ID } from '../emulator-ports.mjs'

export async function waitForPort(port, host = EMULATOR_HOST, timeoutMs = 180_000) {
  const startedAt = Date.now()

  while (Date.now() - startedAt < timeoutMs) {
    try {
      await new Promise((resolve, reject) => {
        const socket = createConnection({ port, host }, () => {
          socket.end()
          resolve(undefined)
        })
        socket.on('error', reject)
      })
      return
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 500))
    }
  }

  throw new Error(`Timed out waiting for ${host}:${port}`)
}

/** The port opens before the functions are loaded; until then every function answers 404. */
async function waitForFunctions(timeoutMs = 60_000) {
  const url = `http://${EMULATOR_HOST}:${EMULATOR_PORTS.functions}/${PROJECT_ID}/${FUNCTIONS_REGION}/ping`
  const startedAt = Date.now()
  while (Date.now() - startedAt < timeoutMs) {
    const response = await fetch(url, { method: 'POST' }).catch(() => null)
    if (response !== null && response.status !== 404) return
    await new Promise((resolve) => setTimeout(resolve, 500))
  }
  throw new Error('Timed out waiting for the functions to load')
}

export async function waitForEmulators({ waitForUi = true } = {}) {
  await waitForPort(EMULATOR_PORTS.firestore)
  await waitForPort(EMULATOR_PORTS.auth)
  await waitForPort(EMULATOR_PORTS.storage)
  await waitForPort(EMULATOR_PORTS.functions)
  await waitForFunctions()
  if (waitForUi) {
    await waitForPort(EMULATOR_PORTS.ui)
  }
}
