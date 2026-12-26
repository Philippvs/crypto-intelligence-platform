import type { AgentId } from './model'

export type SourceProvider = {
  id: string
  name: string
  area: 'SOCIAL' | 'DEVELOPER' | 'ON_CHAIN' | 'RESEARCH'
}

/**
 * Places Grok should check during discovery. This server does not call them: Grok does, with its
 * own tools, and reports each as queried, failed or unavailable. Extend the list freely.
 */
export const DISCOVERY_SOURCES: readonly SourceProvider[] = [
  { id: 'x', name: 'X', area: 'SOCIAL' },
  { id: 'reddit', name: 'Reddit', area: 'SOCIAL' },
  { id: 'discord', name: 'Discord', area: 'SOCIAL' },
  { id: 'telegram', name: 'Telegram', area: 'SOCIAL' },
  { id: 'crypto-forums', name: 'Crypto forums', area: 'SOCIAL' },
  { id: 'github', name: 'GitHub', area: 'DEVELOPER' },
  { id: 'gitlab', name: 'GitLab', area: 'DEVELOPER' },
  { id: 'hackathons', name: 'Hackathons', area: 'DEVELOPER' },
  { id: 'developer-communities', name: 'Developer communities', area: 'DEVELOPER' },
  { id: 'defillama', name: 'DefiLlama', area: 'ON_CHAIN' },
  { id: 'dex-screener', name: 'DEX Screener', area: 'ON_CHAIN' },
  { id: 'geckoterminal', name: 'GeckoTerminal', area: 'ON_CHAIN' },
  { id: 'birdeye', name: 'Birdeye', area: 'ON_CHAIN' },
  { id: 'goplus', name: 'GoPlus Security', area: 'ON_CHAIN' },
  { id: 'dune', name: 'Dune', area: 'ON_CHAIN' },
  { id: 'block-explorers', name: 'Block explorers', area: 'ON_CHAIN' },
  { id: 'coinmarketcap', name: 'CoinMarketCap', area: 'RESEARCH' },
  { id: 'messari', name: 'Messari', area: 'RESEARCH' },
  { id: 'rootdata', name: 'RootData', area: 'RESEARCH' },
  { id: 'cryptorank', name: 'CryptoRank', area: 'RESEARCH' },
  { id: 'token-terminal', name: 'Token Terminal', area: 'RESEARCH' },
  { id: 'project-websites', name: 'Project websites', area: 'RESEARCH' },
  { id: 'whitepapers', name: 'Whitepapers and official docs', area: 'RESEARCH' },
]

export const SEED_NARRATIVES: readonly string[] = [
  'ai-agents',
  'agentic-payments',
  'verifiable-ai',
  'zk-zkvm',
  'depin',
  'rwa',
  'fhe-mpc',
  'prediction-markets',
  'decentralized-computing',
  'privacy',
  'new-l1-l2',
]

export type AgentDefinition = {
  id: AgentId
  name: string
  purpose: string
  enabled: boolean
  /** Where its runs live. */
  runs: 'discovery' | 'research' | 'agent' | 'none'
}

/** Logical roles that Grok takes on. They are not separate processes on this server. */
export const AGENTS: readonly AgentDefinition[] = [
  {
    id: 'discovery',
    name: 'Discovery Agent',
    purpose: 'Finds new projects and updates known ones.',
    enabled: true,
    runs: 'discovery',
  },
  {
    id: 'research',
    name: 'Research Agent',
    purpose: 'Runs the due diligence you approved.',
    enabled: true,
    runs: 'research',
  },
  {
    id: 'technology',
    name: 'Technology Agent',
    purpose: 'Reviews code, architecture and security inside a research run.',
    enabled: true,
    runs: 'agent',
  },
  {
    id: 'onchain',
    name: 'On-Chain Agent',
    purpose: 'Reviews holders, contracts and usage inside a research run.',
    enabled: true,
    runs: 'agent',
  },
  {
    id: 'market',
    name: 'Market Agent',
    purpose: 'Reviews liquidity, valuation and competition inside a research run.',
    enabled: true,
    runs: 'agent',
  },
  {
    id: 'investment',
    name: 'Investment Agent',
    purpose: 'Writes the thesis and the proposal inside a research run.',
    enabled: true,
    runs: 'agent',
  },
  {
    id: 'monitoring',
    name: 'Monitoring Agent',
    purpose: 'Checks watched projects for changes.',
    enabled: true,
    runs: 'agent',
  },
  {
    id: 'execution',
    name: 'Execution Agent',
    purpose: 'Not available. This app cannot place transactions.',
    enabled: false,
    runs: 'none',
  },
]
