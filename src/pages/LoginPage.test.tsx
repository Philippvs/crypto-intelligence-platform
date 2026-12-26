import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { LoginPage } from './LoginPage'

function renderLoginPage(showDemoLogin: boolean): string {
  return renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <LoginPage
        showDemoLogin={showDemoLogin}
        onSuccess={() => undefined}
        onHomeClick={() => undefined}
      />
    </QueryClientProvider>,
  )
}

describe('LoginPage', () => {
  it('offers only Google sign-in in production', () => {
    const markup = renderLoginPage(false)

    expect(markup).toContain('Mit Google anmelden')
    expect(markup).toContain('Back home')
    expect(markup).not.toContain('type="password"')
    expect(markup).not.toContain('type="email"')
  })

  it('offers the prefilled demo login against emulators', () => {
    const markup = renderLoginPage(true)

    expect(markup).toContain('type="password"')
    expect(markup).toContain('value="demo@example.com"')
    expect(markup).not.toContain('Mit Google anmelden')
  })
})
