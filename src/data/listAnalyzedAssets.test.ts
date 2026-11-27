import { describe, expect, it } from 'vitest'

import { deskAssetsFromAnalyses } from './listAnalyzedAssets'

describe('deskAssetsFromAnalyses', () => {
  it('keeps newest-first uniqueness from the DB list', () => {
    expect(deskAssetsFromAnalyses(['sol', 'BTC', 'XRP', 'btc'])).toEqual(['SOL', 'BTC', 'XRP'])
  })

  it('adds a URL-selected asset only when missing from the DB list', () => {
    expect(deskAssetsFromAnalyses(['XRP'], 'doge')).toEqual(['XRP', 'DOGE'])
    expect(deskAssetsFromAnalyses([], 'btc')).toEqual(['BTC'])
    expect(deskAssetsFromAnalyses([])).toEqual([])
  })
})
