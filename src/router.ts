import { createRouter } from '@tanstack/react-router'

import { connectChatGptRoute } from './routes/connectChatGpt'
import { exchangesRoute } from './routes/exchanges'
import { homeRoute } from './routes/home'
import { loginRoute } from './routes/login'
import { moonshotCoinRoute, moonshotRoute } from './routes/moonshot'
import { paperTradingRoute } from './routes/paperTrading'
import { rootRoute } from './routes/root'
import { RouteError } from './routes/routeError'
import { setupsRoute } from './routes/setups'

export const router = createRouter({
  scrollRestoration: true,
  defaultErrorComponent: RouteError,
  routeTree: rootRoute.addChildren([
    homeRoute,
    loginRoute,
    connectChatGptRoute,
    setupsRoute,
    exchangesRoute,
    paperTradingRoute,
    moonshotRoute,
    moonshotCoinRoute,
  ]),
})

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}
