import { MCP_SERVER_NAME, MCP_SERVER_VERSION } from './constants'

export type AppInfo = {
  name: typeof MCP_SERVER_NAME
  version: typeof MCP_SERVER_VERSION
  environment: 'emulator' | 'cloud'
  timestamp: string
}

export function getAppInfo(now: () => Date = () => new Date()): AppInfo {
  const isEmulator = process.env.FUNCTIONS_EMULATOR === 'true'
  return {
    name: MCP_SERVER_NAME,
    version: MCP_SERVER_VERSION,
    environment: isEmulator ? 'emulator' : 'cloud',
    timestamp: now().toISOString(),
  }
}
