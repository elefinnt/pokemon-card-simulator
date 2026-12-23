'use client'

import { useEffect, useState } from 'react'
import { dexSets } from '@/lib/pokemontcg/tcgdex-prices'
import type { SetPrices } from '@/lib/pokemontcg/types'

/** Reuse the public set response across pulls. TCGdex only needs the IDs in view. */
export function useSetPrices(setId?: string, cards?: string, initial?: SetPrices): SetPrices | null {
  const byCard = setId && dexSets[setId]
  const url = !setId || (byCard && !cards) ? null
    : `/api/sets/${encodeURIComponent(setId)}/prices`
  const request = url && byCard && cards ? url + '?cards=' + encodeURIComponent(cards) : url
  const [result, setResult] = useState<{ request: string; prices: SetPrices } | null>(null)
  const needsSnapshot = !initial && !!cards

  useEffect(() => {
    if (!request || !url) return
    const controller = new AbortController()
    let refreshed = false
    async function load(path: string): Promise<SetPrices> {
      const response = await fetch(path, { signal: controller.signal })
      if (!response.ok) throw new Error('Prices unavailable')
      return (await response.json()).prices
    }
    const snapshot = needsSnapshot ? load(url + '?snapshot').catch(() => ({})) : Promise.resolve({})
    if (needsSnapshot) void snapshot.then(prices => {
      if (!refreshed && !controller.signal.aborted) setResult({ request, prices })
    })
    void load(request).catch(() => snapshot).then(prices => {
      refreshed = true
      if (!controller.signal.aborted) setResult({ request, prices })
    })
    return () => controller.abort()
  }, [request, url, needsSnapshot])

  if (!request || result?.request !== request) return initial ?? null
  return initial ? { ...initial, ...result.prices } : result.prices
}
