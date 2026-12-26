export const MCP_SERVER_NAME = 'crypto-intelligence-platform' as const
export const MCP_SERVER_VERSION = '1.10.0-best-only' as const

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
export const MCP_TOOL_LIST_GROWING_PROTOCOLS = 'list_growing_protocols' as const
export const MCP_TOOL_CHECK_TOKEN_SECURITY = 'check_token_security' as const
export const MCP_TOOL_LIST_DEX_POOLS = 'list_dex_pools' as const
export const MCP_TOOL_GET_TOKEN_PROFILE = 'get_token_profile' as const
export const MCP_TOOL_GET_DEX_PRICE_HISTORY = 'get_dex_price_history' as const
export const MCP_TOOL_GET_GITHUB_ACTIVITY = 'get_github_activity' as const
export const MCP_TOOL_COMPARE_ZONES_TO_MARKET = 'compare_zones_to_market' as const

/** Moonshot Lab for Grok. ChatGPT has its own server, behind the user's login. */
export const MOONSHOT_TOOLS = {
  listCoins: 'list_moonshot_coins',
  getCoin: 'get_moonshot_coin',
  saveCoin: 'save_moonshot_coin',
  finishSearch: 'finish_moonshot_search',
} as const
