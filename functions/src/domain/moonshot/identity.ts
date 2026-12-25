import { createHash } from 'node:crypto'

import { slugify } from './chains'
import { MoonshotError } from './errors'

/** Hosts shared by many projects: the path, not the host, identifies the project. */
const SHARED_HOSTS: ReadonlySet<string> = new Set([
  'github.com',
  'gitlab.com',
  'x.com',
  'twitter.com',
  't.me',
  'discord.gg',
  'discord.com',
  'linktr.ee',
  'medium.com',
  'mirror.xyz',
  'notion.site',
  'docs.google.com',
  'sites.google.com',
  'pump.fun',
  'app.virtuals.io',
  'virtuals.io',
  'reddit.com',
  'youtube.com',
  'farcaster.xyz',
  'warpcast.com',
])

/** Stable JSON: key order and `undefined` never change the result. */
export function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, nested]) => nested !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    return `{${entries.map(([key, nested]) => `${JSON.stringify(key)}:${stableStringify(nested)}`).join(',')}}`
  }
  return JSON.stringify(value) ?? 'null'
}

export function hashOf(value: unknown): string {
  return createHash('sha256').update(stableStringify(value)).digest('hex')
}

/** Same content, same id: a repeated call finds the first record instead of adding one. */
export function contentId(prefix: string, value: unknown): string {
  return `${prefix}_${hashOf(value).slice(0, 28)}`
}

export function parseHttpUrl(raw: string): URL {
  let url: URL
  try {
    url = new URL(raw.trim())
  } catch {
    throw new MoonshotError('VALIDATION', `"${raw}" is not a valid URL`)
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new MoonshotError('VALIDATION', `"${raw}" must start with https:// or http://`)
  }
  if (url.username !== '' || url.password !== '') {
    throw new MoonshotError('VALIDATION', 'URLs must not contain credentials')
  }
  return url
}

export function normalizeUrl(raw: string): string {
  const url = parseHttpUrl(raw)
  url.hash = ''
  return url.toString()
}

/** Identity of a project link, e.g. `web:example.org`, `github:owner/repo`, `x:handle`. */
export function identityKeyOfUrl(raw: string): string {
  const url = parseHttpUrl(raw)
  const host = url.hostname.toLowerCase().replace(/^www\./, '')
  const segments = url.pathname.split('/').filter((segment) => segment.length > 0)
  if (!SHARED_HOSTS.has(host)) return `web:${host}`

  if (segments.length === 0) {
    throw new MoonshotError(
      'VALIDATION',
      `${raw} does not identify a project. Give the project's own page on ${host}.`,
    )
  }
  if (host === 'github.com' || host === 'gitlab.com') {
    const path = segments
      .slice(0, 2)
      .join('/')
      .toLowerCase()
      .replace(/\.git$/, '')
    return `${host === 'github.com' ? 'github' : 'gitlab'}:${path}`
  }
  if (host === 'x.com' || host === 'twitter.com') {
    return `x:${segments[0].toLowerCase().replace(/^@/, '')}`
  }
  // Invite codes and other paths can be case-sensitive.
  return `${host}:${segments.slice(0, 3).join('/')}`
}

export function projectIdentityKeys(input: {
  website?: string
  githubUrl?: string
  socialUrls?: readonly string[]
}): string[] {
  const urls = [input.website, input.githubUrl, ...(input.socialUrls ?? [])].filter(
    (url): url is string => url !== undefined,
  )
  return [...new Set(urls.map(identityKeyOfUrl))]
}

export function projectNameKey(name: string): string {
  return slugify(name) || name.trim().toLowerCase()
}

export function tokenIdOf(chain: string, address: string): string {
  // Firestore ids must not contain "/", which Cosmos denoms do.
  return `tok_${chain.replace(':', '-')}_${hashOf(`${chain}|${address}`).slice(0, 24)}`
}
