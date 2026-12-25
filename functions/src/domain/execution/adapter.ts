/**
 * Boundary for a later execution domain. There is deliberately no implementation, no registry and
 * no caller: a proposal cannot reach a chain or an exchange from this codebase.
 *
 * A future adapter needs its own wallets, signer, capital allocation, risk engine and a separate
 * authorization by the user. It must not reuse the read-only exchange clients, and Grok must never
 * see keys. See docs/moonshot-lab/security.md.
 */
export type ExecutionAdapter = {
  id: string
  chains: readonly string[]
  /** Checks an approved proposal without signing anything. */
  simulate: (order: AuthorizedOrder) => Promise<ExecutionQuote>
  /** Signs with an isolated wallet. Must refuse an authorization that was already used. */
  execute: (order: AuthorizedOrder, quote: ExecutionQuote) => Promise<ExecutionReceipt>
}

/** Built from a stored approval, never from input of an agent. */
export type AuthorizedOrder = {
  decisionId: string
  proposalId: string
  parametersHash: string
  chain: string
  contractAddress: string
  budgetUsd: number
  maxSlippagePct: number
}

export type ExecutionQuote = {
  expectedPriceUsd: number
  expectedSlippagePct: number
  validUntil: string
}

export type ExecutionReceipt = {
  transactionId: string
  executedAt: string
}
