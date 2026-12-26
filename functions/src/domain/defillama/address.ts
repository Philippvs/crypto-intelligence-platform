/**
 * Drops a chain prefix like `base:` but keeps Move types like `0x1::coin::Coin`. Starknet addresses
 * come with and without leading zeros.
 */
export function comparableAddress(raw: string): string {
  const address = raw.trim().replace(/^[\w-]+:(?!:)/, '')
  return /^0x/i.test(address) ? address.toLowerCase().replace(/^0x0+/, '0x') : address
}
