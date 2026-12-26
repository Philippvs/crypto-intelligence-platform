import * as v from 'valibot'

const BASE_URL = 'https://api.github.com/'
const API_VERSION = '2022-11-28'
const REQUEST_TIMEOUT_MS = 10_000
/** The secret holds a placeholder while the user has no key. */
const KEY_PATTERN = /^(github_pat_|gh[a-z]_)\w+$/
const PAGE_SIZE = 100

const text = v.nullish(v.string())
const accountSchema = v.object({
  login: v.string(),
  html_url: v.string(),
  type: v.string(),
  blog: text,
  twitter_username: text,
  created_at: v.string(),
  public_repos: v.number(),
})
export type GitHubAccount = v.InferOutput<typeof accountSchema>

const repositorySchema = v.object({
  name: v.string(),
  full_name: v.string(),
  html_url: v.string(),
  description: text,
  homepage: text,
  language: text,
  fork: v.boolean(),
  /** Only sent for a single repository, not in lists. */
  parent: v.optional(v.object({ full_name: v.string() })),
  archived: v.boolean(),
  created_at: v.string(),
  pushed_at: text,
  stargazers_count: v.number(),
  forks_count: v.number(),
})
export type GitHubRepository = v.InferOutput<typeof repositorySchema>

const contributorsSchema = v.array(v.object({ type: v.string() }))
export type GitHubContributor = v.InferOutput<typeof contributorsSchema>[number]

const commitsSchema = v.array(
  v.object({
    // Null when the mail address belongs to no GitHub account.
    author: v.nullish(v.object({ login: v.optional(v.string()), type: v.optional(v.string()) })),
    commit: v.object({ author: v.nullish(v.object({ name: v.string() })) }),
  }),
)
export type GitHubCommit = v.InferOutput<typeof commitsSchema>[number]

const releaseSchema = v.object({ tag_name: v.string(), published_at: text })
export type GitHubRelease = v.InferOutput<typeof releaseSchema>

export type GitHubKeyStatus = 'used' | 'missing' | 'rejected'

/** Null means that GitHub does not have it or does not show it. */
export type GitHubClient = {
  getAccount: (owner: string) => Promise<GitHubAccount | null>
  /** Latest push first, at most 100. */
  listRepositories: (owner: string) => Promise<GitHubRepository[] | null>
  getRepository: (owner: string, name: string) => Promise<GitHubRepository | null>
  /** At most 100. */
  listContributors: (fullName: string) => Promise<GitHubContributor[] | null>
  /** Commits on the main branch, at most 100. */
  listCommitsSince: (fullName: string, since: Date) => Promise<GitHubCommit[] | null>
  getLatestRelease: (fullName: string) => Promise<GitHubRelease | null>
  keyStatus: () => GitHubKeyStatus
}

function isLimitReached(response: Response): boolean {
  return (
    response.status === 429 ||
    (response.status === 403 &&
      (response.headers.get('x-ratelimit-remaining') === '0' ||
        response.headers.has('retry-after')))
  )
}

/** Works without a key (60 calls per hour) and with one (5,000 calls per hour). */
export function createGitHubClient(apiKey: string, fetchImpl: typeof fetch = fetch): GitHubClient {
  const key = apiKey.trim()
  let status: GitHubKeyStatus = KEY_PATTERN.test(key) ? 'used' : 'missing'

  async function send(url: URL, withKey: boolean): Promise<Response> {
    try {
      return await fetchImpl(url, {
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': 'mcp-server',
          'X-GitHub-Api-Version': API_VERSION,
          ...(withKey ? { Authorization: `Bearer ${key}` } : {}),
        },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      })
    } catch {
      throw new Error('GitHub could not be reached. Try again later.')
    }
  }

  async function get<Schema extends v.GenericSchema>(
    schema: Schema,
    path: readonly string[],
    params: Record<string, string> = {},
  ): Promise<v.InferOutput<Schema> | null> {
    const url = new URL(path.map(encodeURIComponent).join('/'), BASE_URL)
    for (const [name, value] of Object.entries(params)) url.searchParams.set(name, value)

    const withKey = status === 'used'
    let response = await send(url, withKey)
    if (response.status === 401 && withKey) {
      // An expired key must not stop the search.
      status = 'rejected'
      response = await send(url, false)
    }
    if (isLimitReached(response)) {
      throw new Error(
        status === 'used'
          ? 'The GitHub limit is used up. Continue without GitHub and try again in one hour.'
          : 'The GitHub limit of 60 calls per hour without a key is used up. Continue without GitHub and try again in one hour. A valid key in the secret GITHUB_TOKEN raises the limit to 5,000.',
      )
    }
    // 403: history too large or blocked. 409: empty repository. 451: taken down.
    if ([204, 403, 404, 409, 451].includes(response.status)) return null
    if (!response.ok) throw new Error(`GitHub answered with status ${response.status}`)
    // Broken JSON fails the schema check.
    const parsed = v.safeParse(schema, await response.json().catch(() => undefined))
    if (!parsed.success) throw new Error('GitHub sent an unexpected answer')
    return parsed.output
  }

  const repoPath = (fullName: string): string[] => ['repos', ...fullName.split('/')]
  const perPage = String(PAGE_SIZE)

  return {
    getAccount: (owner) => get(accountSchema, ['users', owner]),
    listRepositories: (owner) =>
      get(v.array(repositorySchema), ['users', owner, 'repos'], {
        sort: 'pushed',
        per_page: perPage,
      }),
    getRepository: (owner, name) => get(repositorySchema, ['repos', owner, name]),
    listContributors: (fullName) =>
      get(contributorsSchema, [...repoPath(fullName), 'contributors'], { per_page: perPage }),
    listCommitsSince: (fullName, since) =>
      get(commitsSchema, [...repoPath(fullName), 'commits'], {
        since: since.toISOString(),
        per_page: perPage,
      }),
    getLatestRelease: (fullName) =>
      get(releaseSchema, [...repoPath(fullName), 'releases', 'latest']),
    keyStatus: () => status,
  }
}
