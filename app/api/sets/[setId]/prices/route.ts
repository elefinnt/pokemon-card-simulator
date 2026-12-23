import { NextResponse } from 'next/server'
import { PACK_OVERRIDES } from '@/lib/pack-overrides'
import { getPricesForSet } from '@/lib/pokemontcg/prices'
import priceSnapshot from '@/lib/pokemontcg/price-snapshot.json'
import { dexSets, refreshDexPrice } from '@/lib/pokemontcg/tcgdex-prices'
import { binderSetIds, setIdFromCardId } from '@/lib/set-companions'
import type { SetPrices } from '@/lib/pokemontcg/types'

const snapshot: Record<string, SetPrices> = priceSnapshot

export async function GET(
  request: Request,
  { params }: { params: Promise<{ setId: string }> },
) {
  const { setId } = await params
  if (!Object.hasOwn(PACK_OVERRIDES, setId)) {
    return NextResponse.json({ error: 'Unknown pack' }, { status: 404 })
  }

  const sets = binderSetIds(setId)
  const prices: SetPrices = Object.assign({}, ...sets.map(id => snapshot[id]))
  const query = new URL(request.url).searchParams
  const requested = query.get('cards')
  if (requested && dexSets[setId]) {
    // Only known cards in this pack can trigger a lookup, at most one pack
    // per request. Never query a whole set one card at a time on a page load.
    const ids = [...new Set(requested.split(','))]
    if (ids.length > 15 || ids.some(id => !Object.hasOwn(prices, id))) {
      return NextResponse.json({ error: 'Invalid card selection' }, { status: 400 })
    }
    const quotes: SetPrices = {}
    await Promise.all(ids.map(async id => {
      try {
        quotes[id] = await refreshDexPrice(setIdFromCardId(id), id, prices[id])
      } catch {
        quotes[id] = prices[id]
      }
    }))
    return NextResponse.json({ setId, prices: quotes }, {
      headers: { 'Cache-Control': 'private, max-age=300' },
    })
  }

  // Pack openings already carry their dated prices. Binder previews can
  // request the same data immediately while the markets update.
  const live = query.has('snapshot') ? [] : sets.filter(id => !dexSets[id])
  const results = await Promise.allSettled(live.map(getPricesForSet))
  for (const result of results) {
    if (result.status === 'fulfilled') Object.assign(prices, result.value)
  }
  const partial = results.some(result => result.status === 'rejected' || !Object.keys(result.value).length)
  return NextResponse.json({ setId, prices }, {
    headers: {
      'Cache-Control': partial
        ? 'public, max-age=60, s-maxage=60'
        : 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400',
    },
  })
}
