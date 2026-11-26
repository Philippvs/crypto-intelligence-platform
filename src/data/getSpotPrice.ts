import { httpsCallable } from 'firebase/functions'
import * as v from 'valibot'

import { firebaseFunctions } from '../firebase'

const spotResultSchema = v.object({
  spot: v.object({
    asset: v.string(),
    quote: v.string(),
    symbol: v.string(),
    price: v.number(),
    source: v.string(),
    fetchedAt: v.string(),
  }),
  snapshotId: v.nullable(v.string()),
})

export type SpotPriceResult = v.InferOutput<typeof spotResultSchema>

/** Shared market spot helper (Setups desk; reusable by Portfolio later). */
export async function getSpotPrice(asset: string): Promise<SpotPriceResult> {
  const callable = httpsCallable<{ asset: string; quote?: 'USDT' }, unknown>(
    firebaseFunctions,
    'getSpotPrice',
  )
  const result = await callable({ asset: asset.trim().toUpperCase(), quote: 'USDT' })
  return v.parse(spotResultSchema, result.data)
}

export async function getSpotPrices(
  assets: readonly string[],
): Promise<Record<string, SpotPriceResult>> {
  const unique = [...new Set(assets.map((asset) => asset.trim().toUpperCase()).filter(Boolean))]
  const entries = await Promise.all(
    unique.map(async (asset) => {
      try {
        return [asset, await getSpotPrice(asset)] as const
      } catch {
        return [asset, null] as const
      }
    }),
  )
  const out: Record<string, SpotPriceResult> = {}
  for (const [asset, spot] of entries) {
    if (spot !== null) out[asset] = spot
  }
  return out
}
