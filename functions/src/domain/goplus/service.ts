import * as v from 'valibot'

import { normalizeChain, normalizeContractAddress } from '../moonshot/chains'
import type { GoPlusClient } from './client'
import {
  EVM_CHECKS,
  runChecks,
  SOLANA_CHECKS,
  SUI_CHECKS,
  type CheckResult,
  type Finding,
} from './findings'

/** Chains of Moonshot Lab that GoPlus supports, with its ids. */
const EVM_CHAIN_IDS: Readonly<Record<string, string>> = {
  ethereum: '1',
  optimism: '10',
  bsc: '56',
  unichain: '130',
  polygon: '137',
  monad: '143',
  sonic: '146',
  zksync: '324',
  robinhood: '4663',
  mantle: '5000',
  base: '8453',
  arbitrum: '42161',
  avalanche: '43114',
  linea: '59144',
  berachain: '80094',
  blast: '81457',
  scroll: '534352',
  tron: 'tron',
}
const FEW_HOLDERS = 100
/** Built into these chains. It creates and burns bridged tokens, which GoPlus reports as a risk. */
const STANDARD_BRIDGE = '0x4200000000000000000000000000000000000010'
const STANDARD_BRIDGE_CHAINS: ReadonlySet<string> = new Set(['base', 'optimism', 'unichain'])
const BRIDGE_FINDING = 'owner_change_balance'
const NO_OWNER_ADDRESSES: ReadonlySet<string> = new Set([
  '0x0000000000000000000000000000000000000000',
  '0x000000000000000000000000000000000000dead',
])

const amount = v.nullish(v.union([v.string(), v.number()]))
const text = v.nullish(v.string())
const detailsSchema = v.object({
  token_name: text,
  token_symbol: text,
  name: text,
  symbol: text,
  metadata: v.nullish(v.object({ name: text, symbol: text })),
  buy_tax: amount,
  sell_tax: amount,
  transfer_tax: amount,
  owner_address: text,
  creator_percent: amount,
  holder_count: amount,
  holders: v.nullish(
    v.array(
      v.object({
        address: text,
        account: text,
        tag: text,
        percent: amount,
        is_contract: amount,
        is_locked: amount,
      }),
    ),
  ),
  /** Trading pools; the field with the address differs per chain and version. */
  dex: v.nullish(v.array(v.object({ pair: text, id: text, pool_manager: text }))),
  trust_list: amount,
  trusted_token: amount,
  is_in_cex: v.nullish(v.object({ cex_list: v.nullish(v.array(v.string())) })),
  note: text,
  other_potential_risks: text,
})

export type TokenHolder = {
  address: string
  tag: string | null
  percent: number | null
  isContract: boolean | null
  /** Locked or burned. */
  isLocked: boolean | null
  /** A trading pool of this token. */
  isPool: boolean
}

export type TokenSecurity = CheckResult & {
  chain: string
  contractAddress: string
  name: string | null
  symbol: string | null
  buyTaxPercent: number | null
  sellTaxPercent: number | null
  transferTaxPercent: number | null
  /**
   * NONE: nobody can use owner rights. BRIDGE: the official bridge of the chain owns the contract.
   * Only known for EVM chains and Tron.
   */
  owner: { status: 'ACTIVE' | 'BRIDGE' | 'NONE' | 'UNKNOWN'; address: string | null }
  creatorPercent: number | null
  holderCount: number | null
  /** Share of the largest holders in the list, including exchanges, pools and locked tokens. */
  topHoldersPercent: number | null
  topHolders: TokenHolder[]
  isOnTrustList: boolean
  centralizedExchanges: string[]
  notes: string[]
}

export type TokenSecurityResult = {
  source: 'Powered by GoPlus Security'
  asOf: string
  found: boolean
  /** True when GoPlus could check only a part, so many checks can be unknown. */
  isPartial: boolean
  token: TokenSecurity | null
}

export type GoPlusService = {
  checkToken: (input: { chain: string; contractAddress: string }) => Promise<TokenSecurityResult>
}

function toNumber(raw: string | number | null | undefined): number | null {
  if (raw === null || raw === undefined || raw === '') return null
  const value = Number(raw)
  return Number.isFinite(value) ? value : null
}

/** GoPlus writes shares as 0 to 1. */
function toPercent(raw: string | number | null | undefined): number | null {
  const share = toNumber(raw)
  return share === null ? null : Number((share * 100).toFixed(2))
}

function toFlag(raw: string | number | null | undefined): boolean | null {
  const value = toNumber(raw)
  return value === null ? null : value === 1
}

/** Only addresses of EVM chains ignore upper and lower case. */
function comparable(address: string): string {
  return address.startsWith('0x') ? address.toLowerCase() : address
}

function ownerOf(chain: string, address: string | null | undefined): TokenSecurity['owner'] {
  if (address === null || address === undefined) return { status: 'UNKNOWN', address: null }
  // GoPlus sends an empty text when the contract has no owner.
  if (address === '' || NO_OWNER_ADDRESSES.has(address.toLowerCase())) {
    return { status: 'NONE', address: null }
  }
  const isBridge = STANDARD_BRIDGE_CHAINS.has(chain) && address.toLowerCase() === STANDARD_BRIDGE
  return { status: isBridge ? 'BRIDGE' : 'ACTIVE', address }
}

export function createGoPlusService(deps: {
  client: GoPlusClient
  now?: () => Date
}): GoPlusService {
  const now = deps.now ?? (() => new Date())

  return {
    async checkToken(input) {
      const chain = normalizeChain(input.chain)
      const requested = input.contractAddress.trim()
      const { address: contractAddress } = normalizeContractAddress(chain, requested)

      const chainId = EVM_CHAIN_IDS[chain]
      if (chainId === undefined && chain !== 'solana' && chain !== 'sui') {
        const supported = [...Object.keys(EVM_CHAIN_IDS), 'solana', 'sui'].join(', ')
        throw new Error(`GoPlus cannot check tokens on ${chain}. Supported: ${supported}.`)
      }
      const report = await deps.client.getTokenSecurity(
        chainId === undefined
          ? { family: chain === 'solana' ? 'solana' : 'sui' }
          : { family: 'evm', chainId },
        contractAddress,
      )
      const base = { source: 'Powered by GoPlus Security', asOf: now().toISOString() } as const
      if (report === null) return { ...base, found: false, isPartial: false, token: null }

      const parsed = v.safeParse(detailsSchema, report.fields)
      if (!parsed.success) throw new Error('GoPlus sent an unexpected answer')
      const details = parsed.output

      const otherChecks = chain === 'solana' ? SOLANA_CHECKS : SUI_CHECKS
      const checks = runChecks(report.fields, chainId === undefined ? otherChecks : EVM_CHECKS)

      const owner = ownerOf(chain, details.owner_address)
      const isBridgeFinding = ({ check }: Finding): boolean =>
        owner.status === 'BRIDGE' && check === BRIDGE_FINDING
      const holderCount = toNumber(details.holder_count)
      const extraWarnings: Finding[] =
        holderCount !== null && holderCount < FEW_HOLDERS
          ? [
              {
                check: 'few_holders',
                meaning: `Only ${holderCount} holders. Typical for fake or abandoned tokens.`,
              },
            ]
          : []
      const pools = new Set(
        (details.dex ?? [])
          .flatMap(({ pair, id, pool_manager }) => [pair, id, pool_manager])
          .flatMap((address) => (address ? [comparable(address)] : [])),
      )
      const topHolders = (details.holders ?? []).map((holder): TokenHolder => ({
        address: holder.address ?? holder.account ?? 'unknown',
        isPool: pools.has(comparable(holder.address ?? holder.account ?? 'unknown')),
        tag: holder.tag || null,
        percent: toPercent(holder.percent),
        isContract: toFlag(holder.is_contract),
        isLocked: toFlag(holder.is_locked),
      }))
      const shares = topHolders.flatMap(({ percent }) => (percent === null ? [] : [percent]))
      return {
        ...base,
        found: true,
        isPartial: report.isPartial,
        token: {
          chain,
          contractAddress,
          name: details.token_name ?? details.metadata?.name ?? details.name ?? null,
          symbol: details.token_symbol ?? details.metadata?.symbol ?? details.symbol ?? null,
          critical: checks.critical.filter((finding) => !isBridgeFinding(finding)),
          warnings: [
            ...checks.warnings,
            ...checks.critical.filter(isBridgeFinding).map(({ check }) => ({
              check,
              meaning:
                'The official bridge of this chain creates and burns tokens. Normal for bridged tokens; check the token on its main chain too.',
            })),
            ...extraWarnings,
          ],
          unknownChecks: checks.unknownChecks,
          buyTaxPercent: toPercent(details.buy_tax),
          sellTaxPercent: toPercent(details.sell_tax),
          transferTaxPercent: toPercent(details.transfer_tax),
          owner,
          creatorPercent: toPercent(details.creator_percent),
          holderCount,
          topHoldersPercent:
            shares.length === 0
              ? null
              : Number(shares.reduce((sum, share) => sum + share, 0).toFixed(2)),
          topHolders,
          isOnTrustList: toFlag(details.trust_list ?? details.trusted_token) === true,
          centralizedExchanges: details.is_in_cex?.cex_list ?? [],
          notes: [details.note, details.other_potential_risks].filter(
            (note): note is string => typeof note === 'string' && note !== '',
          ),
        },
      }
    },
  }
}
