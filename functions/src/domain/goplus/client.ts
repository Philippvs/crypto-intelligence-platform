import * as v from 'valibot'

const BASE_URL = 'https://api.gopluslabs.io'
const CODE_OK = 1
/** GoPlus is still analysing the token; the answer holds what it knows so far. */
const CODE_PARTIAL = 2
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
export function createGoPlusClient(fetchImpl: typeof fetch = fetch): GoPlusClient {
  return {
    async getTokenSecurity(target, contractAddress) {
      const path =
        target.family === 'evm'
          ? `/api/v1/token_security/${encodeURIComponent(target.chainId)}`
          : `/api/v1/${target.family}/token_security`
      const url = new URL(path, BASE_URL)
      url.searchParams.set('contract_addresses', contractAddress)

      let response: Response
      try {
        response = await fetchImpl(url)
      } catch {
        throw new Error('GoPlus could not be reached. Try again later.')
      }
      if (!response.ok) throw new Error(`GoPlus answered with status ${response.status}`)
      const parsed = v.safeParse(responseSchema, await response.json().catch(() => undefined))
      if (!parsed.success) throw new Error('GoPlus sent an unexpected answer')

      const { code, message, result } = parsed.output
      if (code === CODE_NOT_A_TOKEN) return null
      if (code !== CODE_OK && code !== CODE_PARTIAL) {
        throw new Error(`GoPlus answered with code ${code}${message ? `: ${message}` : ''}`)
      }
      // One address was requested, so there is at most one entry.
      const [fields] = Object.values(result ?? {})
      return fields === undefined ? null : { fields, isPartial: code === CODE_PARTIAL }
    },
  }
}
