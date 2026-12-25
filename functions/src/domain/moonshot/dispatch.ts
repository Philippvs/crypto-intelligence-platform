import type { ResearchDispatch, ResearchRun } from './model'

/** Tells an outside orchestrator that approved research is waiting. */
export type ResearchDispatcher = {
  notify: (run: ResearchRun) => Promise<Omit<ResearchDispatch, 'at'>>
}

const POLLING_HINT = 'The scheduled Grok research routine will pick it up.'
const REQUEST_TIMEOUT_MS = 10_000
const MAX_ATTEMPTS = 2

/**
 * Starts a Grok routine through its webhook trigger: POST with `Authorization: Bearer <key>`.
 * A 200 only means that Grok accepted the request. The run becomes RUNNING when Grok calls
 * start_moonshot_research, never because of this response.
 */
export function createGrokWebhookDispatcher(config: {
  url: string
  key: string
  fetchImpl?: typeof fetch
}): ResearchDispatcher {
  const fetchImpl = config.fetchImpl ?? fetch
  const url = config.url.trim()
  const key = config.key.trim()
  const configured = url.startsWith('https://') && key.length > 0 && key !== 'none'

  return {
    async notify(run) {
      if (!configured) {
        return {
          status: 'NOT_CONFIGURED',
          detail: `No Grok webhook is configured. ${POLLING_HINT}`,
        }
      }
      let detail = ''
      for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
        try {
          const response = await fetchImpl(url, {
            method: 'POST',
            headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({
              event: 'moonshot.research.approved',
              researchRunId: run.id,
              projectId: run.projectId,
            }),
            signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
          })
          if (response.ok) {
            return { status: 'ACCEPTED', detail: 'Grok accepted the start request.' }
          }
          detail = `Grok answered with HTTP ${response.status}.`
          if (response.status < 500 && response.status !== 429) break
        } catch (error) {
          // Never include the URL or key: this text is shown in the app.
          detail =
            error instanceof Error && error.name === 'TimeoutError'
              ? 'Grok did not answer within 10 seconds.'
              : 'Grok could not be reached.'
        }
      }
      return { status: 'FAILED', detail: `${detail} ${POLLING_HINT}` }
    },
  }
}
