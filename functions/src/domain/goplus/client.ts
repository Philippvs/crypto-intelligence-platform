import * as v from 'valibot'

const BASE_URL = 'https://api.gopluslabs.io'
const CODE_OK = 1
/**
 * The answer holds only a part: 2 while GoPlus is still analysing the token, 3 when it cannot read
 * the contract, for example for tokens that are built into Base.
 */
const PARTIAL_CODES: ReadonlySet<number> = new Set([2, 3])
/** Sent with HTTP status 200, so a retry by status does not notice it. */
const CODE_TOO_MANY_REQUESTS = 4029
const RETRY_DELAYS_MS = [2_000, 6_000]
const CODE_NOT_A_TOKEN = 7012

const responseSchema = v.object({
  code: v.number(),
  message: v.nullish(v.string()),
  result: v.nullish(v.record(v.string(), v.record(v.string(), v.unknown()))),
})

/** Fields differ per chain, so the readers of each chain family check them. */
export type GoPlusReport = { fields: Record<string, unknown>; isPartial: boolean }

export type GoPlusClient = {
  /** `evm` also covers Tron. Null when GoPlus does not know the token. */
  getTokenSecurity: (
    target: { family: 'evm'; chainId: string } | { family: 'solana' | 'sui' },
    contractAddress: string,
  ) => Promise<GoPlusReport | null>
}

/** Public API of GoPlus Security; it needs no key. */
export function createGoPlusClient(
  fetchImpl: typeof fetch = fetch,
  wait: (ms: number) => Promise<void> = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
): GoPlusClient {
  async function load(url: URL): Promise<v.InferOutput<typeof responseSchema>> {
    let response: Response
    try {
      response = await fetchImpl(url)
    } catch {
      throw new Error('GoPlus could not be reached. Try again later.')
    }
    if (!response.ok) throw new Error(`GoPlus answered with status ${response.status}`)
    const parsed = v.safeParse(responseSchema, await response.json().catch(() => undefined))
    if (!parsed.success) throw new Error('GoPlus sent an unexpected answer')
    return parsed.output
  }

  return {
    async getTokenSecurity(target, contractAddress) {
      const path =
        target.family === 'evm'
          ? `/api/v1/token_security/${encodeURIComponent(target.chainId)}`
          : `/api/v1/${target.family}/token_security`
      const url = new URL(path, BASE_URL)
      url.searchParams.set('contract_addresses', contractAddress)

      let answer = await load(url)
      for (const delayMs of RETRY_DELAYS_MS) {
        if (answer.code !== CODE_TOO_MANY_REQUESTS) break
        await wait(delayMs)
        answer = await load(url)
      }
      const { code, message, result } = answer
      if (code === CODE_TOO_MANY_REQUESTS) {
        throw new Error('GoPlus gets too many requests. Wait one minute, then repeat this call.')
      }
      if (code === CODE_NOT_A_TOKEN) return null
      if (code !== CODE_OK && !PARTIAL_CODES.has(code)) {
        throw new Error(`GoPlus answered with code ${code}${message ? `: ${message}` : ''}`)
      }
      // One address was requested, so there is at most one entry.
      const [fields] = Object.values(result ?? {})
      return fields === undefined ? null : { fields, isPartial: PARTIAL_CODES.has(code) }
    },
  }
}
