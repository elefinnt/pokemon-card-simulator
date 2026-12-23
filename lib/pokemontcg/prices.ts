import { cached } from './cache'
import { fetchAllCardsForSet } from './cards'
import type { RawCardPrices, SetPrices } from './types'

// Cardmarket uses zero for prints without sales data.
function price(value?: number | null): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : undefined
}

/** Price updates are independent of the committed card pools used for draws. */
export function getPricesForSet(setId: string): Promise<SetPrices> {
  return cached(`prices:${setId}`, async () => {
    const cards = await fetchAllCardsForSet<RawCardPrices>(setId, 'id,cardmarket,tcgplayer', {
      timeoutMs: 15000,
      retryDelayMs: 1000,
    })
    const prices: SetPrices = {}
    for (const { id, cardmarket, tcgplayer } of cards) {
      const prints = tcgplayer?.prices
      const entry = {
        avg30Eur: price(cardmarket?.prices?.avg30),
        reverseAvg30Eur: price(cardmarket?.prices?.reverseHoloAvg30),
        // Some sets only print the standard rare as a holofoil.
        marketUsd: price((prints?.normal ?? prints?.holofoil)?.market),
        holoMarketUsd: price(prints?.holofoil?.market),
        reverseMarketUsd: price(prints?.reverseHolofoil?.market),
      }
      if (Object.values(entry).some(value => value !== undefined)) {
        prices[id] = {
          ...entry,
          cardmarketUpdatedAt: cardmarket?.updatedAt,
          tcgplayerUpdatedAt: tcgplayer?.updatedAt,
        }
      }
    }
    return prices
  })
}
