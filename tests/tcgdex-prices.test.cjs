const { test } = require('node:test')
const assert = require('node:assert/strict')
const { dexCardId, dexPrices } = require('../lib/pokemontcg/tcgdex-prices.ts')

test('TCGdex IDs use each expansion’s numbering and preserve lettered cards', () => {
  for (const [local, expected] of [
    ['base1-4', 'base1-4'], ['me2pt5-7', 'me02.5-007'], ['me2pt5-295', 'me02.5-295'],
    ['me3-10', 'me03-010'], ['me4-2', 'me04-002'], ['me5-120', 'me05-120'],
    ['me6-1', 'me06-001'], ['me55-8', '30th-008'], ['me55-R', '30th-R'],
  ]) {
    assert.equal(dexCardId(local.split('-')[0], local), expected, local)
  }
  assert.equal(dexCardId('me6', 'me5-1'), undefined)
  assert.equal(dexCardId('unknown', 'unknown-1'), undefined)
  assert.equal(dexCardId('constructor', 'constructor-1'), undefined)
})

test('Classic Collection uses checklist order and distinguishes shared collector numbers', () => {
  assert.equal(dexCardId('me55c', 'me55c-4'), '30th-c-001')
  assert.equal(dexCardId('me55c', 'me55c-106p'), '30th-c-022')
  assert.equal(dexCardId('me55c', 'me55c-106m'), '30th-c-023')
  assert.equal(dexCardId('me55c', 'me55c-106'), '30th-c-024')
  assert.equal(dexCardId('me55c', 'me55c-203'), '30th-c-030')
  assert.equal(dexCardId('me55c', 'me55c-1'), undefined)
})

const card = {
  id: 'me06-001', name: 'Heracross', variants: { reverse: true },
  pricing: {
    cardmarket: { unit: 'EUR', avg30: 0.03, 'avg30-holo': 0.08, updated: '2026-12-21T12:00:00Z' },
    tcgplayer: {
      unit: 'USD', updated: '2026-12-22T09:54:08.340Z',
      normal: { marketPrice: 0.10 }, holofoil: { marketPrice: 0.17 },
      'reverse-holofoil': { marketPrice: 0.22 },
    },
  },
}

test('ordinary, holo and reverse quotes stay separate with their provider dates', () => {
  const prices = dexPrices(card)
  assert.equal(prices.avg30Eur, 0.03)
  assert.equal(prices.marketUsd, 0.10)
  assert.equal(prices.holoMarketUsd, 0.17)
  assert.equal(prices.reverseAvg30Eur, 0.08)
  assert.equal(prices.reverseMarketUsd, 0.22)
  assert.equal(prices.reverseLabel, undefined)
  assert.equal(prices.cardmarketUpdatedAt, '2026-12-21')
  assert.equal(prices.tcgplayerUpdatedAt, '2026-12-22')
})

test('holo-only cards use the primary average and holo market without inventing a reverse', () => {
  const prices = dexPrices({
    id: 'me02.5-125', name: 'Mega Gengar ex', variants: { reverse: false },
    pricing: {
      cardmarket: { unit: 'EUR', avg30: 2.15, 'avg30-holo': 4 },
      tcgplayer: { unit: 'USD', holofoil: { marketPrice: 1.87 }, 'reverse-holofoil': { marketPrice: 5 } },
    },
  })
  assert.equal(prices.avg30Eur, 2.15)
  assert.equal(prices.marketUsd, 1.87)
  assert.equal(prices.holoMarketUsd, 1.87)
  assert.equal(prices.reverseAvg30Eur, undefined)
  assert.equal(prices.reverseMarketUsd, undefined)
})

test('Ascended Heroes uses the labeled Poké Ball reverse over energy or generic quotes', () => {
  const prices = dexPrices({
    ...card, id: 'me02.5-001',
    variants_detailed: [
      { type: 'reverse', foil: 'energy', pricing: { cardmarket: { unit: 'EUR', 'avg30-holo': 8 } } },
      { type: 'reverse', foil: 'pokeball', pricing: {
        cardmarket: { unit: 'EUR', 'avg30-holo': 1.23 },
        tcgplayer: { unit: 'USD', 'reverse-holofoil': { marketPrice: 2.34 } },
      } },
    ],
  })
  assert.equal(prices.reverseLabel, 'Poké Ball reverse')
  assert.equal(prices.reverseAvg30Eur, 1.23)
  assert.equal(prices.reverseMarketUsd, 2.34)
  assert.equal(prices.avg30Eur, 0.03)
  assert.equal(prices.marketUsd, 0.10)
})

test('wrong currencies, missing pricing and invalid amounts never become quotes', () => {
  const cardmarket = { ...card.pricing.cardmarket, unit: 'USD' }
  const tcgplayer = { ...card.pricing.tcgplayer, unit: 'EUR' }
  assert.equal(dexPrices({ ...card, pricing: { cardmarket, tcgplayer } }), undefined)
  const partial = dexPrices({ ...card, pricing: { ...card.pricing, cardmarket } })
  assert.equal(partial.avg30Eur, undefined)
  assert.equal(partial.reverseAvg30Eur, undefined)
  assert.equal(partial.marketUsd, 0.10)
  assert.equal(dexPrices({ ...card, pricing: undefined }), undefined)
  assert.equal(dexPrices({ ...card, pricing: {
    cardmarket: { unit: 'EUR', avg30: 0, 'avg30-holo': -1 },
    tcgplayer: { unit: 'USD', normal: { marketPrice: null }, holofoil: { marketPrice: Infinity } },
  } }), undefined)
})
