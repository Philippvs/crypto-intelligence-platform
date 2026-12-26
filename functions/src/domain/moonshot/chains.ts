import { MoonshotError } from './errors'

type AddressFamily = 'evm' | 'solana' | 'move' | 'cosmos' | 'ton' | 'tron' | 'starknet' | 'near'

const CHAIN_FAMILIES: Readonly<Record<string, AddressFamily>> = {
  ethereum: 'evm',
  base: 'evm',
  arbitrum: 'evm',
  optimism: 'evm',
  polygon: 'evm',
  bsc: 'evm',
  avalanche: 'evm',
  linea: 'evm',
  scroll: 'evm',
  zksync: 'evm',
  blast: 'evm',
  mantle: 'evm',
  sonic: 'evm',
  berachain: 'evm',
  hyperevm: 'evm',
  monad: 'evm',
  unichain: 'evm',
  robinhood: 'evm',
  solana: 'solana',
  sui: 'move',
  aptos: 'move',
  injective: 'cosmos',
  osmosis: 'cosmos',
  cosmoshub: 'cosmos',
  ton: 'ton',
  tron: 'tron',
  starknet: 'starknet',
  near: 'near',
}

const CHAIN_ALIASES: Readonly<Record<string, string>> = {
  eth: 'ethereum',
  mainnet: 'ethereum',
  'arbitrum-one': 'arbitrum',
  op: 'optimism',
  'op-mainnet': 'optimism',
  matic: 'polygon',
  'polygon-pos': 'polygon',
  bnb: 'bsc',
  'bnb-chain': 'bsc',
  'binance-smart-chain': 'bsc',
  avax: 'avalanche',
  'avalanche-c-chain': 'avalanche',
  'zksync-era': 'zksync',
  sol: 'solana',
  'robinhood-chain': 'robinhood',
  inj: 'injective',
}

export const SUPPORTED_CHAINS: readonly string[] = Object.keys(CHAIN_FAMILIES)

export type AddressCheck = 'FORMAT_VALID' | 'FORMAT_UNKNOWN'

export function slugify(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

/** Known names and aliases map to one id; new chains must be written as `other:<name>`. */
export function normalizeChain(raw: string): string {
  const trimmed = raw.trim().toLowerCase()
  if (trimmed.startsWith('other:')) {
    const name = slugify(trimmed.slice('other:'.length))
    if (name.length === 0) throw new MoonshotError('VALIDATION', 'other:<chain> needs a name')
    const known = CHAIN_ALIASES[name] ?? name
    return known in CHAIN_FAMILIES ? known : `other:${name}`
  }
  const slug = slugify(trimmed)
  const id = CHAIN_ALIASES[slug] ?? slug
  if (Object.prototype.hasOwnProperty.call(CHAIN_FAMILIES, id)) return id
  throw new MoonshotError(
    'VALIDATION',
    `Unknown chain "${raw}". Use one of ${SUPPORTED_CHAINS.join(', ')}, or "other:<name>" for a chain that is not listed.`,
  )
}

const BASE58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'

function base58ByteLength(value: string): number | null {
  let number = 0n
  for (const char of value) {
    const digit = BASE58.indexOf(char)
    if (digit === -1) return null
    number = number * 58n + BigInt(digit)
  }
  const leadingZeros = /^1*/.exec(value)?.[0].length ?? 0
  const hex = number === 0n ? '' : number.toString(16)
  return leadingZeros + Math.ceil(hex.length / 2)
}

function normalizeForFamily(family: AddressFamily, address: string): string | null {
  switch (family) {
    case 'evm':
      return /^0x[0-9a-fA-F]{40}$/.test(address) && !/^0x0{40}$/.test(address)
        ? address.toLowerCase()
        : null
    case 'solana':
      return base58ByteLength(address) === 32 ? address : null
    case 'move': {
      const match = /^0x([0-9a-fA-F]{1,64})((?:::[A-Za-z_][A-Za-z0-9_]*){2}(?:<.+>)?)?$/.exec(
        address,
      )
      return match === null ? null : `0x${match[1].toLowerCase()}${match[2] ?? ''}`
    }
    case 'cosmos':
      if (/^0x[0-9a-fA-F]{40}$/.test(address)) return address.toLowerCase()
      return /^(ibc\/[0-9A-F]{64}|peggy0x[0-9a-fA-F]{40}|factory\/[a-z0-9]+1[a-z0-9]{38,58}\/[\w.\-/]+|[a-z]+1[a-z0-9]{38,58})$/.test(
        address,
      )
        ? address
        : null
    case 'ton':
      return /^([EU]Q[A-Za-z0-9_-]{46}|-?\d+:[0-9a-fA-F]{64})$/.test(address) ? address : null
    case 'tron':
      return /^T/.test(address) && base58ByteLength(address) === 25 ? address : null
    case 'starknet':
      return /^0x[0-9a-fA-F]{1,64}$/.test(address) ? address.toLowerCase() : null
    case 'near':
      return /^([a-z0-9]+([-_.][a-z0-9]+)*|[0-9a-f]{64})$/.test(address) &&
        address.length >= 2 &&
        address.length <= 64
        ? address
        : null
  }
}

/** Checks the format only. It does not prove that a contract exists at the address. */
export function normalizeContractAddress(
  chain: string,
  raw: string,
): { address: string; check: AddressCheck } {
  const address = raw.trim()
  const family = CHAIN_FAMILIES[chain]
  if (family === undefined) {
    if (!/^[\w:./\-<>]{3,200}$/.test(address)) {
      throw new MoonshotError('VALIDATION', `"${raw}" is not a usable contract address`)
    }
    return { address, check: 'FORMAT_UNKNOWN' }
  }
  const normalized = normalizeForFamily(family, address)
  if (normalized === null) {
    throw new MoonshotError(
      'VALIDATION',
      `"${raw}" is not a valid contract address on ${chain}. Check that chain and address belong together.`,
    )
  }
  return { address: normalized, check: 'FORMAT_VALID' }
}
