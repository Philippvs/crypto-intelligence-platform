export type Severity = 'critical' | 'warning'

type Check = {
  field: string
  severity: Severity
  meaning: string
  /** Values that mean trouble. Default: "1". */
  badValues?: readonly string[]
  /** GoPlus leaves the field out when there is nothing to report. */
  optional?: boolean
}

export type Finding = { check: string; meaning: string }
export type CheckResult = {
  critical: Finding[]
  warnings: Finding[]
  /** Checks without a result. They did not pass. */
  unknownChecks: string[]
}

export const EVM_CHECKS: readonly Check[] = [
  { field: 'is_honeypot', severity: 'critical', meaning: 'The token probably cannot be sold.' },
  { field: 'cannot_buy', severity: 'critical', meaning: 'The token cannot be bought.' },
  {
    field: 'cannot_sell_all',
    severity: 'critical',
    meaning: 'Holders cannot sell all their tokens at once.',
  },
  {
    field: 'is_open_source',
    severity: 'critical',
    badValues: ['0'],
    meaning: 'The contract code is not public, so most risks cannot be checked.',
  },
  { field: 'hidden_owner', severity: 'critical', meaning: 'The contract has a hidden owner.' },
  {
    field: 'can_take_back_ownership',
    severity: 'critical',
    meaning: 'Given-up ownership can be taken back.',
  },
  {
    field: 'owner_change_balance',
    severity: 'critical',
    meaning: 'The owner can change balances of holders.',
  },
  { field: 'selfdestruct', severity: 'critical', meaning: 'The contract can destroy itself.' },
  {
    field: 'is_airdrop_scam',
    severity: 'critical',
    optional: true,
    meaning: 'The token is known as an airdrop scam.',
  },
  {
    field: 'is_true_token',
    severity: 'critical',
    badValues: ['0'],
    optional: true,
    meaning: 'The token is a fake of another one.',
  },
  {
    field: 'fake_token',
    severity: 'critical',
    optional: true,
    meaning: 'The token imitates a well-known one.',
  },
  {
    // Often the creator is a public tool that anybody can use, so it says little about this token.
    field: 'honeypot_with_same_creator',
    severity: 'warning',
    badValues: ['>0'],
    meaning: 'The same creator has made tokens that cannot be sold. It can be a public tool.',
  },
  {
    field: 'is_proxy',
    severity: 'warning',
    meaning: 'The contract can be replaced, and GoPlus skips most other checks for it.',
  },
  { field: 'is_mintable', severity: 'warning', meaning: 'New tokens can be created.' },
  { field: 'transfer_pausable', severity: 'warning', meaning: 'Transfers can be paused.' },
  { field: 'is_blacklisted', severity: 'warning', meaning: 'Addresses can be blocked.' },
  { field: 'is_whitelisted', severity: 'warning', meaning: 'Some addresses can be favoured.' },
  { field: 'slippage_modifiable', severity: 'warning', meaning: 'Trading taxes can be changed.' },
  {
    field: 'personal_slippage_modifiable',
    severity: 'warning',
    meaning: 'Trading taxes can be set for single addresses.',
  },
  { field: 'is_anti_whale', severity: 'warning', meaning: 'Trade or holding size is limited.' },
  {
    field: 'anti_whale_modifiable',
    severity: 'warning',
    meaning: 'The limit for trade or holding size can be changed.',
  },
  { field: 'trading_cooldown', severity: 'warning', meaning: 'There is a wait between trades.' },
  {
    field: 'external_call',
    severity: 'warning',
    meaning: 'The contract depends on other contracts.',
  },
  {
    field: 'gas_abuse',
    severity: 'warning',
    optional: true,
    meaning: 'The token uses the gas of its holders for something else.',
  },
]

export const SOLANA_CHECKS: readonly Check[] = [
  { field: 'non_transferable', severity: 'critical', meaning: 'The token cannot be transferred.' },
  {
    field: 'default_account_state',
    severity: 'critical',
    badValues: ['2'],
    meaning: 'New accounts are frozen until the project unfreezes them.',
  },
  {
    field: 'balance_mutable_authority',
    severity: 'critical',
    meaning: 'An authority can change balances of holders.',
  },
  { field: 'closable', severity: 'warning', meaning: 'The token program can be closed.' },
  { field: 'freezable', severity: 'warning', meaning: 'Accounts can be frozen.' },
  { field: 'mintable', severity: 'warning', meaning: 'New tokens can be created.' },
  { field: 'metadata_mutable', severity: 'warning', meaning: 'Name and logo can be changed.' },
  {
    field: 'default_account_state_upgradable',
    severity: 'warning',
    meaning: 'New accounts can be set to frozen.',
  },
  { field: 'transfer_fee_upgradable', severity: 'warning', meaning: 'Transfer fees can change.' },
  {
    field: 'transfer_hook_upgradable',
    severity: 'warning',
    meaning: 'Code that runs on every transfer can be added or changed.',
  },
]

export const SUI_CHECKS: readonly Check[] = [
  // GoPlus uses both 1 and 2 for "available".
  ...(
    [
      ['mintable', 'New tokens can be created.'],
      ['blacklist', 'Addresses can be blocked.'],
      ['contract_upgradeable', 'The contract can be replaced.'],
      ['metadata_modifiable', 'Name and logo can be changed.'],
    ] as const
  ).map(([field, meaning]): Check => ({
    field,
    severity: 'warning',
    badValues: ['1', '2'],
    meaning,
  })),
]

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

/** EVM fields are plain values; other chains wrap them as `{ status }` or `{ value }`. */
function valueOf(raw: unknown): string | null {
  const value = isRecord(raw) ? (raw.status ?? raw.value) : raw
  if (typeof value !== 'string' && typeof value !== 'number') return null
  const text = String(value).trim()
  return text === '' ? null : text
}

function isBad(value: string, badValues: readonly string[]): boolean {
  return badValues.some((bad) => (bad === '>0' ? Number(value) > 0 : value === bad))
}

export function runChecks(fields: Record<string, unknown>, checks: readonly Check[]): CheckResult {
  const result: CheckResult = { critical: [], warnings: [], unknownChecks: [] }
  for (const { field, severity, meaning, badValues = ['1'], optional = false } of checks) {
    const value = valueOf(fields[field])
    if (value === null) {
      if (!optional) result.unknownChecks.push(field)
    } else if (isBad(value, badValues)) {
      const list = severity === 'critical' ? result.critical : result.warnings
      list.push({ check: field, meaning })
    }
  }
  return result
}
