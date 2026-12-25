const REQUEST_TIMEOUT_MS = 8_000
const RETRY_DELAYS_MS = [250, 1_000]

function isTemporaryStatus(status: number): boolean {
  return status === 429 || status >= 500
}

/** `fetch` with a timeout and two retries for network errors, rate limits and 5xx. */
export function createResilientFetch(
  fetchImpl: typeof fetch = fetch,
  wait: (ms: number) => Promise<void> = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
): typeof fetch {
  return async (input, init) => {
    for (const delayMs of RETRY_DELAYS_MS) {
      try {
        const response = await fetchImpl(input, {
          ...init,
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        })
        if (!isTemporaryStatus(response.status)) return response
      } catch {
        // Retry below; the last attempt reports its own error.
      }
      await wait(delayMs)
    }
    return fetchImpl(input, { ...init, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) })
  }
}
