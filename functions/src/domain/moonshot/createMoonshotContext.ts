import { createDefiLlamaClient } from '../defillama/client'
import { createDefiLlamaService, type DefiLlamaService } from '../defillama/service'
import { createDexScreenerClient } from '../dexscreener/client'
import { createDexScreenerService, type DexScreenerService } from '../dexscreener/service'
import { createGoPlusClient } from '../goplus/client'
import { createGoPlusService, type GoPlusService } from '../goplus/service'
import { createResilientFetch } from '../market/resilientFetch'
import type { MoonshotContext } from './context'
import { createFirestoreMoonshotStore } from './store'

export type OnchainSources = {
  dexScreener: DexScreenerService
  goPlus: GoPlusService
  defiLlama: DefiLlamaService
}

/** Lives as long as the instance, so that requests share the cached list of DefiLlama. */
export const onchainSources: OnchainSources = {
  dexScreener: createDexScreenerService({
    client: createDexScreenerClient(createResilientFetch()),
  }),
  goPlus: createGoPlusService({ client: createGoPlusClient(createResilientFetch()) }),
  defiLlama: createDefiLlamaService({ client: createDefiLlamaClient(createResilientFetch()) }),
}

export function createMoonshotContext(): MoonshotContext {
  return {
    store: createFirestoreMoonshotStore(),
    sources: onchainSources,
    now: () => new Date(),
  }
}
