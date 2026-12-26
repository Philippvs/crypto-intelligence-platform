import type {
  GitHubAccount,
  GitHubClient,
  GitHubCommit,
  GitHubKeyStatus,
  GitHubRepository,
} from './client'

const RECENT_DAYS = 90
const DAY_MS = 24 * 60 * 60 * 1000
const MAX_OTHER_REPOSITORIES = 5
/** Besides the best known one. Each costs one call. */
const CHECKED_LATEST = 2

export type RepositorySummary = {
  name: string
  url: string
  description: string | null
  website: string | null
  language: string | null
  isFork: boolean
  isArchived: boolean
  createdAt: string
  lastPushAt: string | null
  stars: number
  forks: number
}

/** Bots are not counted as people. Null means unknown, not 0. */
export type RepositoryActivity = RepositorySummary & {
  forkOf: string | null
  commits90d: number | null
  authors90d: number | null
  topAuthorPercent90d: number | null
  contributors: number | null
  latestRelease: { name: string; publishedAt: string | null } | null
}

export type GitHubActivity = {
  source: 'GitHub'
  asOf: string
  key: GitHubKeyStatus
  found: boolean
  account: {
    name: string
    url: string
    isOrganization: boolean
    website: string | null
    x: string | null
    createdAt: string
    publicRepositories: number
    /** Null when the link named one repository. */
    repositoriesPushed90d: number | null
  } | null
  repository: RepositoryActivity | null
  otherRepositories: RepositorySummary[]
}

export type GitHubService = {
  getActivity: (input: { url: string }) => Promise<GitHubActivity>
}

/** Takes links to an account or to anything inside a repository, and also `owner/name`. */
export function parseGitHubUrl(raw: string): { owner: string; name: string | null } {
  const path = raw.trim().replace(/^(https?:\/\/)?(www\.)?github\.com\//i, '')
  // Pages below orgs/ belong to the account, for example orgs/acme/repositories.
  const isAccountPage = /^orgs\//i.test(path)
  const match = /^([a-z\d][a-z\d-]*)(?:\/([\w.-]+))?(?:[/?#].*)?$/i.exec(
    path.replace(/^orgs\//i, ''),
  )
  const owner = match?.[1]
  const name = isAccountPage ? undefined : match?.[2]?.replace(/\.git$/i, '')
  if (owner === undefined || name === '.' || name === '..') {
    throw new Error('url must be a GitHub link such as https://github.com/owner/repository')
  }
  return { owner, name: name || null }
}

function summarize(repository: GitHubRepository): RepositorySummary {
  return {
    name: repository.full_name,
    url: repository.html_url,
    description: repository.description || null,
    website: repository.homepage || null,
    language: repository.language ?? null,
    isFork: repository.fork,
    isArchived: repository.archived,
    createdAt: repository.created_at,
    lastPushAt: repository.pushed_at ?? null,
    stars: repository.stargazers_count,
    forks: repository.forks_count,
  }
}

function countAuthors(commits: readonly GitHubCommit[]) {
  const counts = new Map<string, number>()
  for (const { author, commit } of commits) {
    const name = author?.login ?? commit.author?.name
    if (name === undefined || author?.type === 'Bot' || name.endsWith('[bot]')) continue
    counts.set(name, (counts.get(name) ?? 0) + 1)
  }
  const total = [...counts.values()].reduce((sum, count) => sum + count, 0)
  return {
    authors: counts.size,
    topPercent: total === 0 ? null : Math.round((Math.max(...counts.values()) / total) * 100),
  }
}

export function createGitHubService(deps: {
  client: GitHubClient
  now?: () => Date
}): GitHubService {
  const { client } = deps
  const now = deps.now ?? (() => new Date())

  async function loadActivity(
    repository: GitHubRepository,
    commits: GitHubCommit[] | null,
  ): Promise<RepositoryActivity> {
    const name = repository.full_name
    const [contributors, release] = await Promise.all([
      client.listContributors(name),
      client.getLatestRelease(name),
    ])
    const authors = commits === null ? null : countAuthors(commits)
    return {
      ...summarize(repository),
      forkOf: repository.parent?.full_name ?? null,
      commits90d: commits?.length ?? null,
      authors90d: authors?.authors ?? null,
      topAuthorPercent90d: authors?.topPercent ?? null,
      contributors: contributors?.filter(({ type }) => type !== 'Bot').length ?? null,
      latestRelease:
        release === null
          ? null
          : { name: release.tag_name, publishedAt: release.published_at ?? null },
    }
  }

  /** The best known repository is often finished, while the team works on a newer one. */
  async function findBusiest(
    candidates: readonly GitHubRepository[],
    since: Date,
  ): Promise<{ repository: GitHubRepository; commits: GitHubCommit[] | null } | null> {
    const checked = await Promise.all(
      candidates.map(async (repository) => ({
        repository,
        commits: await client.listCommitsSince(repository.full_name, since),
      })),
    )
    // The first one wins a tie.
    return (
      checked.sort((a, b) => (b.commits?.length ?? -1) - (a.commits?.length ?? -1)).at(0) ?? null
    )
  }

  function describeAccount(account: GitHubAccount, pushed: number | null) {
    return {
      name: account.login,
      url: account.html_url,
      isOrganization: account.type === 'Organization',
      website: account.blog || null,
      x: account.twitter_username ? `https://x.com/${account.twitter_username}` : null,
      createdAt: account.created_at,
      publicRepositories: account.public_repos,
      repositoriesPushed90d: pushed,
    }
  }

  return {
    async getActivity({ url }) {
      const { owner, name } = parseGitHubUrl(url)
      const at = now()
      const since = new Date(at.getTime() - RECENT_DAYS * DAY_MS)
      const isRecent = ({ pushed_at }: GitHubRepository): boolean =>
        typeof pushed_at === 'string' && Date.parse(pushed_at) >= since.getTime()

      // One after the other, so that an expired key is noticed by the first call.
      const account = await client.getAccount(owner)
      let candidates: GitHubRepository[] = []
      let ranked: GitHubRepository[] = []
      let pushed: number | null = null
      if (account !== null && name !== null) {
        const repository = await client.getRepository(owner, name)
        candidates = repository === null ? [] : [repository]
      } else if (account !== null) {
        const all = (await client.listRepositories(owner)) ?? []
        pushed = all.filter(isRecent).length
        // Own and living work says more than an old or copied repository with many stars.
        ranked = [...all].sort(
          (a, b) =>
            Number(a.fork) - Number(b.fork) ||
            Number(isRecent(b)) - Number(isRecent(a)) ||
            b.stargazers_count - a.stargazers_count,
        )
        const best = ranked.slice(0, 1)
        const latest = all.filter(
          (other) => !other.fork && isRecent(other) && !best.includes(other),
        )
        candidates = [...best, ...latest.slice(0, CHECKED_LATEST)]
      }

      const main = await findBusiest(candidates, since)
      const repository = main === null ? null : await loadActivity(main.repository, main.commits)
      return {
        source: 'GitHub',
        asOf: at.toISOString(),
        key: client.keyStatus(),
        found: name === null ? account !== null : repository !== null,
        account: account === null ? null : describeAccount(account, pushed),
        repository,
        otherRepositories: ranked
          .filter((other) => other !== main?.repository)
          .slice(0, MAX_OTHER_REPOSITORIES)
          .map(summarize),
      }
    },
  }
}
