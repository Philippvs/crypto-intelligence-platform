export const MCP_SERVER_NAME = 'crypto-intelligence-platform' as const
export const MCP_SERVER_VERSION = '0.10.0-goplus' as const

export const MCP_TOOL_GET_APP_INFO = 'get_app_info' as const
export const MCP_TOOL_FETCH_ANALYST_VIDEOS = 'fetch_analyst_videos' as const
export const MCP_TOOL_FETCH_TELEGRAM_MESSAGES = 'fetch_telegram_messages' as const
export const MCP_TOOL_LIST_TELEGRAM_MESSAGES = 'list_telegram_messages' as const
export const MCP_TOOL_LIST_ANALYSES = 'list_analyses' as const
export const MCP_TOOL_SAVE_ANALYSIS = 'save_analysis' as const
export const MCP_TOOL_SAVE_TRADE_SETUPS = 'save_trade_setups' as const
export const MCP_TOOL_LIST_TRADE_SETUPS = 'list_trade_setups' as const
export const MCP_TOOL_GET_SPOT_PRICE = 'get_spot_price' as const
export const MCP_TOOL_SEARCH_DEX_TOKENS = 'search_dex_tokens' as const
export const MCP_TOOL_GET_DEX_TOKEN_MARKET = 'get_dex_token_market' as const
export const MCP_TOOL_GET_CMC_MARKET = 'get_cmc_market' as const
export const MCP_TOOL_GET_DEFI_PROTOCOL = 'get_defi_protocol' as const
export const MCP_TOOL_CHECK_TOKEN_SECURITY = 'check_token_security' as const
export const MCP_TOOL_COMPARE_ZONES_TO_MARKET = 'compare_zones_to_market' as const

/**
 * Moonshot Lab. User approvals are deliberately missing: Grok must never get them.
 * The server for ChatGPT has them, behind the user's own login (see ../chatgpt/server.ts).
 */
export const MOONSHOT_TOOLS = {
  startDiscovery: 'start_moonshot_discovery_run',
  getDiscovery: 'get_moonshot_discovery_run',
  completeDiscovery: 'complete_moonshot_discovery_run',
  failDiscovery: 'fail_moonshot_discovery_run',
  discoveryHistory: 'get_moonshot_discovery_history',
  listProjects: 'list_moonshot_projects',
  getProject: 'get_moonshot_project',
  upsertProject: 'upsert_moonshot_project',
  upsertToken: 'upsert_moonshot_token',
  saveSource: 'save_moonshot_source',
  saveObservation: 'save_moonshot_observation',
  saveScore: 'save_moonshot_score',
  startResearch: 'start_moonshot_research',
  getResearch: 'get_moonshot_research',
  saveFinding: 'save_moonshot_research_finding',
  saveReport: 'save_moonshot_research_report',
  completeResearch: 'complete_moonshot_research',
  failResearch: 'fail_moonshot_research',
  researchHistory: 'get_project_research_history',
  rejectProject: 'reject_moonshot_project',
  addToWatchlist: 'add_moonshot_project_to_watchlist',
  removeFromWatchlist: 'remove_moonshot_project_from_watchlist',
  pendingResearch: 'list_pending_research_approvals',
  createProposal: 'create_investment_proposal',
  getProposal: 'get_investment_proposal',
  listProposals: 'list_investment_proposals',
  listAgents: 'list_moonshot_agents',
  getAgentRun: 'get_moonshot_agent_run',
  startAgentRun: 'start_moonshot_agent_run',
  completeAgentRun: 'complete_moonshot_agent_run',
  failAgentRun: 'fail_moonshot_agent_run',
  agentHistory: 'get_moonshot_agent_run_history',
} as const
