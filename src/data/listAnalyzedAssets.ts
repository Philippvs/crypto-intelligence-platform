import { collection, getDocs, limit, orderBy, query } from 'firebase/firestore'

import { firestore } from '../firebase'
import { parseAnalysisDocument } from './analysisSchemas'

/** Unique assets in newest-analysis-first order. Optionally keep a URL-selected asset visible. */
export function deskAssetsFromAnalyses(discovered: readonly string[], selected?: string): string[] {
  const ordered: string[] = []
  const seen = new Set<string>()

  const push = (raw: string): void => {
    const asset = raw.trim().toUpperCase()
    if (asset.length === 0 || seen.has(asset)) return
    seen.add(asset)
    ordered.push(asset)
  }

  for (const asset of discovered) push(asset)
  if (selected !== undefined) push(selected)
  return ordered
}

/** Assets that already have at least one analysis, newest first. */
export async function listAnalyzedAssets(): Promise<string[]> {
  const discovered = await loadAssetSymbols()
  return deskAssetsFromAnalyses(discovered)
}

async function loadAssetSymbols(): Promise<string[]> {
  try {
    const snapshot = await getDocs(
      query(collection(firestore, 'analyses'), orderBy('createdAt', 'desc'), limit(80)),
    )
    return symbolsFromDocs(snapshot.docs)
  } catch {
    const loose = await getDocs(query(collection(firestore, 'analyses'), limit(80)))
    const docs = [...loose.docs].sort((a, b) => {
      const aCreated = String(a.data().createdAt ?? '')
      const bCreated = String(b.data().createdAt ?? '')
      return bCreated.localeCompare(aCreated)
    })
    return symbolsFromDocs(docs)
  }
}

function symbolsFromDocs(
  docs: ReadonlyArray<{ id: string; data: () => Record<string, unknown> }>,
): string[] {
  const symbols: string[] = []
  for (const doc of docs) {
    const parsed = parseAnalysisDocument(doc.id, doc.data())
    if (parsed !== null) symbols.push(parsed.asset)
  }
  return symbols
}
