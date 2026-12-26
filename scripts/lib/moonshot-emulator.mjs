import { createRequire } from 'node:module'

import { EMULATOR_HOST, EMULATOR_PORTS, PROJECT_ID } from '../emulator-ports.mjs'

/**
 * Moonshot domain of the compiled functions, connected to the local Firestore emulator only: the
 * host is always set here, so these scripts can never reach a real project.
 */
export function openMoonshotEmulator() {
  process.env.FIRESTORE_EMULATOR_HOST = `${EMULATOR_HOST}:${EMULATOR_PORTS.firestore}`

  // The compiled functions use their own firebase-admin, so the app must come from there.
  const requireFromFunctions = createRequire(
    new URL('../../functions/package.json', import.meta.url),
  )
  const { initializeApp } = requireFromFunctions('firebase-admin/app')
  const { getFirestore } = requireFromFunctions('firebase-admin/firestore')
  const { createFirestoreMoonshotStore } = requireFromFunctions('./lib/domain/moonshot/store.js')
  initializeApp({ projectId: PROJECT_ID })

  return {
    store: createFirestoreMoonshotStore(),
    async reset() {
      const db = getFirestore()
      const collections = await db.listCollections()
      await Promise.all(
        collections
          .filter((collection) => collection.id.startsWith('moonshot'))
          .map((collection) => db.recursiveDelete(collection)),
      )
    },
  }
}
