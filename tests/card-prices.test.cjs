const { test } = require('node:test')
const assert = require('node:assert/strict')
const { createElement } = require('react')
const { renderToStaticMarkup } = require('react-dom/server')
const { CardPrices } = require('../components/card-prices.tsx')
const { CardReveal } = require('../components/card-reveal.tsx')
const { PulledCardsGrid } = require('../components/pulled-cards-grid.tsx')
const { CardZoomModal } = require('../components/card-zoom-modal.tsx')

const card = { id: 'test-1', name: 'Test', rarity: 'Common', tier: 'common', foil: false }
const prices = {
  'test-1': {
    avg30Eur: 1.2, reverseAvg30Eur: 2.34,
    marketUsd: 3.45, holoMarketUsd: 4.56, reverseMarketUsd: 5.67,
    cardmarketUpdatedAt: '2026/07/01', tcgplayerUpdatedAt: '2026/10/15',
  },
}

function renderPrice(print, data = prices) {
  return renderToStaticMarkup(createElement(CardPrices, { card: { ...card, ...print }, prices: data }))
}

test('the reveal distinguishes the two sources, currencies and update dates', () => {
  const html = renderPrice({})
  assert.match(html, /Cardmarket 30-day avg.*€1\.20.*1 Jul 2026/)
  assert.match(html, /TCGplayer market.*US\$3\.45.*15 Oct 2026/)
  assert.match(renderPrice({ foil: true }), /US\$4\.56/)
  assert.match(renderPrice({ foil: true, reverseHolo: true }), /€2\.34.*US\$5\.67/)
})

test('unpriced variants never borrow ordinary prices and missing data never looks free', () => {
  assert.match(renderPrice({}, null), /Loading prices/)
  assert.match(renderPrice({ masterBall: true }), /Prices unavailable/)
  const normalOnly = { 'test-1': { marketUsd: 1 } }
  assert.match(renderPrice({ reverseHolo: true }, normalOnly), /Prices unavailable/)
  const partial = renderPrice({}, normalOnly)
  assert.match(partial, /Unavailable.*US\$1\.00/)
  assert.doesNotMatch(partial, /€0\.00/)
})

test('the face-down reveal hides prices and the summary keeps duplicate prints distinct', () => {
  const pack = { id: 'test', name: 'Test pack' }
  const cards = [card, { ...card, foil: true, reverseHolo: true }]
  const props = { pack, cards, prices, bestTier: 'common' }
  const back = renderToStaticMarkup(createElement(CardReveal, props))
  assert.doesNotMatch(back, /Cardmarket|TCGplayer|€|US\$/)
  const summary = renderToStaticMarkup(createElement(PulledCardsGrid, props))
  assert.match(summary, /€1\.20.*US\$3\.45.*€2\.34.*US\$5\.67/)
})

test('a binder preview separates reference prices even when the stored foil flag is true', () => {
  const collected = { ...card, setId: 'test', foil: true, count: 2 }
  const html = renderToStaticMarkup(createElement(CardZoomModal, {
    card: collected, prices: { 'test-1': { ...prices['test-1'], reverseLabel: 'Energy reverse' } },
  }))
  assert.match(html, /Standard print.*Cardmarket 30-day avg.*€1\.20.*TCGplayer market.*US\$3\.45/)
  assert.match(html, /Energy reverse.*€2\.34.*US\$5\.67/)
  assert.doesNotMatch(html, /US\$4\.56/)
})
