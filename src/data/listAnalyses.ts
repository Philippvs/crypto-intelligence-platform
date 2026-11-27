import { collection, getDocs, limit, orderBy, query, where } from 'firebase/firestore'

import { firestore } from '../firebase'
import { parseAnalysisDocument, type AnalysisDocument } from './analysisSchemas'

export async function listAnalysesByAsset(asset: string, max = 5): Promise<AnalysisDocument[]> {
  const normalized = asset.trim().toUpperCase()

  try {
    const snapshot = await getDocs(
      query(
        collection(firestore, 'analyses'),
        where('asset', '==', normalized),
        orderBy('createdAt', 'desc'),
        limit(max),
      ),
    )
    return snapshot.docs
      .map((doc) => parseAnalysisDocument(doc.id, doc.data()))
      .filter((item): item is AnalysisDocument => item !== null)
  } catch {
    const loose = await getDocs(
      query(collection(firestore, 'analyses'), where('asset', '==', normalized)),
    )
    return loose.docs
      .map((doc) => parseAnalysisDocument(doc.id, doc.data()))
      .filter((item): item is AnalysisDocument => item !== null)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, max)
  }
}
