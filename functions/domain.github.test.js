import assert from 'node:assert/strict'
import test from 'node:test'

import { createGitHubClient } from './lib/domain/github/client.js'
import { createGitHubService, parseGitHubUrl } from './lib/domain/github/service.js'

const KEY = 'github_pat_abc123'
const NOW = '2026-12-26T12:00:00.000Z'

const account = {
  login: 'acme',
  html_url: 'https://github.com/acme',
  type: 'Organization',
  blog: 'https://acme.example',
  twitter_username: 'acme',
  created_at: '2024-01-01T00:00:00Z',
  public_repos: 3,
}

function repo(name, overrides = {}) {
  return {
    name,
    full_name: `acme/${name}`,
    html_url: `https://github.com/acme/${name}`,
    description: '',
    homepage: null,
    language: 'Solidity',
    fork: false,
    archived: false,
    created_at: '2024-02-01T00:00:00Z',
    pushed_at: '2026-12-20T00:00:00Z',
    stargazers_count: 10,
    forks_count: 2,
    ...overrides,
  }
}

const commit = (login, type = 'User') => ({
  author: { login, type },
  commit: { author: { name: login, email: 'private@acme.example' } },
})

/** `routes` maps a path to a body, or to a function that returns a Response. */
function setup(routes, key = '') {
  const calls = []
  const service = createGitHubService({
    now: () => new Date(NOW),
    client: createGitHubClient(key, async (input, init) => {
      const url = new URL(input)
      calls.push({ url, headers: init.headers })
      const answer = routes[url.pathname]
      if (typeof answer === 'function') return answer(init)
      return answer === undefined
        ? new Response('{}', { status: 404 })
        : new Response(JSON.stringify(answer))
    }),
  })
  return { service, calls }
}

const routes = (overrides = {}) => ({
  '/users/acme': account,
  '/repos/acme/core': repo('core', { fork: true, parent: { full_name: 'other/core' } }),
  '/repos/acme/core/commits': [
    commit('ann'),
    commit('ann'),
    commit('ann'),
    commit('bob'),
    commit('dependabot[bot]', 'Bot'),
  ],
  '/repos/acme/core/contributors': [{ type: 'User' }, { type: 'User' }, { type: 'Bot' }],
  '/repos/acme/core/releases/latest': { tag_name: 'v1', published_at: '2026-12-01T00:00:00Z' },
  ...overrides,
})

test('links are reduced to owner and repository', () => {
  for (const [url, owner, name] of [
    ['https://github.com/acme', 'acme', null],
    ['https://github.com/acme/', 'acme', null],
    ['https://github.com/orgs/acme/repositories?q=x', 'acme', null],
    ['github.com/acme/core.git', 'acme', 'core'],
    ['https://www.github.com/acme/core/tree/main/src?x=1#top', 'acme', 'core'],
    ['acme/core', 'acme', 'core'],
  ]) {
    assert.deepEqual(parseGitHubUrl(url), { owner, name }, url)
  }
  for (const url of ['https://acme.example/x', 'https://github.com/', 'acme/..', 'a b']) {
    assert.throws(() => parseGitHubUrl(url), /must be a GitHub link/, url)
  }
})

test('a repository shows people without bots, its origin and no mail addresses', async () => {
  const { service, calls } = setup(routes())
  const result = await service.getActivity({ url: 'https://github.com/acme/core' })
  assert.equal(result.found, true)
  assert.equal(result.key, 'missing')
  assert.equal(result.account.website, 'https://acme.example')
  const { repository } = result
  assert.equal(repository.forkOf, 'other/core')
  assert.equal(repository.commits90d, 5)
  assert.equal(repository.authors90d, 2)
  assert.equal(repository.topAuthorPercent90d, 75)
  assert.equal(repository.contributors, 2)
  assert.equal(repository.latestRelease.name, 'v1')
  assert.equal(repository.description, null)
  assert.ok(!JSON.stringify(result).includes('private@'))
  const commits = calls.find(({ url }) => url.pathname.endsWith('/commits'))
  assert.equal(commits.url.searchParams.get('since'), '2026-09-27T12:00:00.000Z')
  assert.ok(calls.every(({ headers }) => headers.Authorization === undefined))
})

test('an account shows the repository the team works on', async () => {
  const { service } = setup(
    routes({
      '/users/acme/repos': [
        repo('copy', { fork: true, stargazers_count: 900 }),
        repo('old', { pushed_at: '2025-01-01T00:00:00Z', stargazers_count: 500 }),
        repo('small', { stargazers_count: 1 }),
        repo('core'),
      ],
    }),
  )
  const result = await service.getActivity({ url: 'https://github.com/acme' })
  assert.equal(result.repository.name, 'acme/core')
  assert.equal(result.account.repositoriesPushed90d, 3)
  assert.equal(result.repository.commits90d, 5)
  assert.deepEqual(
    result.otherRepositories.map(({ name }) => name),
    ['acme/small', 'acme/old', 'acme/copy'],
  )
})

test('a finished repository with many stars does not hide the current work', async () => {
  const { service } = setup(
    routes({
      '/users/acme/repos': [repo('core'), repo('famous', { stargazers_count: 900 })],
      '/repos/acme/famous/commits': [],
    }),
  )
  const result = await service.getActivity({ url: 'acme' })
  assert.equal(result.repository.name, 'acme/core')
  assert.deepEqual(
    result.otherRepositories.map(({ name }) => name),
    ['acme/famous'],
  )
})

test('missing parts are unknown, not zero', async () => {
  const { service } = setup(
    routes({
      '/repos/acme/core/commits': () => new Response('{}', { status: 409 }),
      '/repos/acme/core/contributors': () => new Response('{}', { status: 403 }),
      '/repos/acme/core/releases/latest': undefined,
    }),
  )
  const { repository } = await service.getActivity({ url: 'acme/core' })
  assert.deepEqual(
    [repository.commits90d, repository.contributors, repository.latestRelease],
    [null, null, null],
  )
})

test('unknown accounts and repositories are not found', async () => {
  const nobody = await setup({}).service.getActivity({ url: 'github.com/nobody' })
  assert.deepEqual([nobody.found, nobody.account], [false, null])
  const missing = await setup(routes()).service.getActivity({ url: 'acme/missing' })
  assert.deepEqual([missing.found, missing.repository], [false, null])
  assert.equal(missing.account.name, 'acme')
})

test('a key is used, a placeholder is not', async () => {
  const withKey = setup(routes(), `${KEY}\n`)
  assert.equal((await withKey.service.getActivity({ url: 'acme/core' })).key, 'used')
  assert.ok(withKey.calls.every(({ headers }) => headers.Authorization === `Bearer ${KEY}`))
  const placeholder = setup(routes(), 'none')
  assert.equal((await placeholder.service.getActivity({ url: 'acme/core' })).key, 'missing')
  assert.ok(placeholder.calls.every(({ headers }) => headers.Authorization === undefined))
})

test('an expired key is reported and the search goes on without it', async () => {
  const { service, calls } = setup(
    routes({
      '/users/acme': ({ headers }) =>
        headers.Authorization
          ? new Response('{}', { status: 401 })
          : new Response(JSON.stringify(account)),
    }),
    KEY,
  )
  const result = await service.getActivity({ url: 'acme/core' })
  assert.equal(result.key, 'rejected')
  assert.equal(result.found, true)
  assert.equal(calls.filter(({ headers }) => headers.Authorization).length, 1)
})

test('a used-up limit and other failures are readable', async () => {
  const limit = () => new Response('{}', { status: 403, headers: { 'x-ratelimit-remaining': '0' } })
  for (const [answer, key, message] of [
    [limit, '', /60 calls per hour without a key/],
    [limit, KEY, /limit is used up. Continue without GitHub/],
    [() => new Response('{}', { status: 500 }), '', /status 500/],
    [() => new Response('<html>'), '', /unexpected answer/],
    [
      () => {
        throw new Error('offline')
      },
      '',
      /could not be reached/,
    ],
  ]) {
    const { service, calls } = setup(routes({ '/users/acme': answer }), key)
    await assert.rejects(service.getActivity({ url: 'acme/core' }), message)
    assert.equal(calls.length, 1)
  }
})
