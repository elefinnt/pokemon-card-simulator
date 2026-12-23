import { cached } from './cache'
import type { SetPrices } from './types'

// These expansions lack market data in the Pokémon TCG API. Its Base Set
// feed also predates the current Cardmarket and TCGplayer price guides.
export const dexSets: Record<string, string> = {
  base1: 'base1', me2pt5: 'me02.5', me3: 'me03', me4: 'me04', me5: 'me05',
  me55: '30th', me55c: '30th-c', me6: 'me06',
}

// Classic Collection uses the original number (sometimes shared by
// several prints) locally. TCGdex enumerates these in checklist order.
const classic = [
  '4', '5', '11', '11g', '18', '19', '25', '33', '41', '43',
  '47', '50', '57', '58', '69', '85', '89', '94', '99', '100',
  '101', '106p', '106m', '106', '108', '114', '123', '138', '149', '203',
]

export function dexCardId(setId: string, id: string): string | undefined {
  if (!Object.hasOwn(dexSets, setId) || !id.startsWith(setId + '-')) return
  let number = id.slice(setId.length + 1)
  if (setId === 'me55c') {
    const index = classic.indexOf(number)
    if (index < 0) return
    number = String(index + 1)
  }
  if (setId !== 'base1' && /^\d+$/.test(number)) number = number.padStart(3, '0')
  return dexSets[setId] + '-' + number
}

interface Market {
  unit: string
  updated?: string
  avg30?: number
  'avg30-holo'?: number
}
interface Print { marketPrice?: number }
interface Player {
  unit: string
  updated?: string
  normal?: Print
  holofoil?: Print
  'reverse-holofoil'?: Print
}
interface DexPricing { cardmarket?: Market; tcgplayer?: Player }
interface DexCard {
  id: string
  name: string
  pricing?: DexPricing
  variants?: { reverse?: boolean }
  variants_detailed?: { type: string; foil?: string; pricing?: DexPricing }[]
}

function amount(value?: number) {
  return value && Number.isFinite(value) && value > 0 ? value : undefined
}

export function dexPrices(card: DexCard): SetPrices[string] | undefined {
  const market = card.pricing?.cardmarket
  const player = card.pricing?.tcgplayer
  // Ascended Heroes lists multiple patterned reverses as separate products.
  // Use a single named product for both quotes.
  const reverses = card.variants_detailed?.filter(v => v.type === 'reverse' && v.pricing)
  const pattern = reverses?.find(v => v.foil === 'pokeball') ?? reverses?.find(v => v.foil === 'energy')
  const reverse = card.variants?.reverse ? pattern?.pricing ?? card.pricing : undefined
  const reverseMarket = reverse?.cardmarket
  const reversePlayer = reverse?.tcgplayer
  const values = {
    avg30Eur: market?.unit === 'EUR' ? amount(market.avg30) : undefined,
    marketUsd: player?.unit === 'USD' ? amount((player.normal ?? player.holofoil)?.marketPrice) : undefined,
    holoMarketUsd: player?.unit === 'USD' ? amount(player.holofoil?.marketPrice) : undefined,
    reverseAvg30Eur: reverseMarket?.unit === 'EUR' ? amount(reverseMarket['avg30-holo']) : undefined,
    reverseMarketUsd: reversePlayer?.unit === 'USD' ? amount(reversePlayer['reverse-holofoil']?.marketPrice) : undefined,
  }
  if (!Object.values(values).some(value => value !== undefined)) return
  return {
    ...values,
    reverseLabel: pattern ? (pattern.foil === 'energy' ? 'Energy reverse' : 'Poké Ball reverse') : undefined,
    cardmarketUpdatedAt: (market ?? reverseMarket)?.updated?.slice(0, 10),
    tcgplayerUpdatedAt: (player ?? reversePlayer)?.updated?.slice(0, 10),
  }
}

/** TCGdex lists prices on individual cards. Only refresh the cards on screen. */
export function refreshDexPrice(setId: string, id: string, previous: SetPrices[string]) {
  const key = dexCardId(setId, id)
  if (!key) return previous
  return cached('dex-price:' + key, async () => {
    const response = await fetch('https://api.tcgdex.net/v2/en/cards/' + encodeURIComponent(key), {
      signal: AbortSignal.timeout(4000),
      next: { revalidate: 86400 },
    })
    if (!response.ok) throw new Error('TCGdex HTTP ' + response.status)
    const card: DexCard = await response.json()
    if (card.id !== key) throw new Error('Unexpected TCGdex card')
    return dexPrices(card) ?? previous
  })
}
