import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

import {
  demoProjectId,
  emulatorHost,
  emulatorPorts,
  functionsRegion,
} from './src/data/emulatorPorts.ts'

/** Same paths as the rewrites to the function `chatgpt` in firebase.json. */
const chatGptProxy = {
  '^/(oauth|chatgpt|\\.well-known)/': {
    target: `http://${emulatorHost}:${emulatorPorts.functions}`,
    rewrite: (path: string) => `/${demoProjectId}/${functionsRegion}/chatgpt${path}`,
  },
}

export default defineConfig({
  plugins: [react()],
  server: {
    port: 3100,
    host: '127.0.0.1',
    proxy: chatGptProxy,
  },
  preview: {
    port: 3100,
    host: '127.0.0.1',
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
  },
})
