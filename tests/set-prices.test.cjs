const { beforeEach, test } = require('node:test')
const assert = require('node:assert/strict')
const { GET } = require('../app/api/sets/[setId]/prices/route.ts')
const { clearCache } = require('../lib/pokemontcg/cache.ts')
const { getPricesForSet } = require('../lib/pokemontcg/prices.ts')
const snapshot = require('../lib/pokemontcg/price-snapshot.json')

beforeEach(clearCache)

function pricesFor(setId, query = '') {
  return GET(new Request(`http://localhost/api/sets/${setId}/prices${query}`), {
    params: Promise.resolve({ setId }),
  })
}

test('only curated packs can trigger price lookups', async t => {
  const fetch = t.mock.method(global, 'fetch', async () => Response.json({ data: [] }))
  for (const id of ['unknown', 'constructor', 'swsh9tg']) {
    assert.equal((await pricesFor(id)).status, 404)
  }
  assert.equal(fetch.mock.callCount(), 0)
})

test('prices keep currencies, source dates and prints separate and skip unavailable values', async t => {
  const data = [
    {
      id: 'sv3pt5-1',
      cardmarket: { updatedAt: '2026/04/01', prices: { avg30: 0.42, reverseHoloAvg30: 1.22 } },
      tcgplayer: { updatedAt: '2026/05/05', prices: {
        normal: { market: 0.51 }, holofoil: { market: 2 }, reverseHolofoil: { market: 1.53 },
      } },
    },
    { id: 'sv3pt5-2', cardmarket: { prices: { avg30: 0, reverseHoloAvg30: -1 } } },
    { id: 'sv3pt5-3', tcgplayer: { prices: { normal: { market: null, mid: 9 } } } },
    { id: 'sv3pt5-4' },
    { id: 'sv3pt5-6', tcgplayer: { prices: { holofoil: { market: 8.02 } } } },
  ]
  const fetch = t.mock.method(global, 'fetch', async () => Response.json({ data, totalCount: data.length }))
  assert.deepEqual(JSON.parse(JSON.stringify(await getPricesForSet('sv3pt5'))), {
      'sv3pt5-1': {
        avg30Eur: 0.42, reverseAvg30Eur: 1.22, marketUsd: 0.51, holoMarketUsd: 2,
        reverseMarketUsd: 1.53, cardmarketUpdatedAt: '2026/04/01', tcgplayerUpdatedAt: '2026/05/05',
      },
      'sv3pt5-6': { marketUsd: 8.02, holoMarketUsd: 8.02 },
  })
  const query = new URL(fetch.mock.calls[0].arguments[0]).searchParams
  assert.equal(query.get('q'), 'set.id:sv3pt5')
  assert.deepEqual(query.get('select').split(',').sort(), ['cardmarket', 'id', 'tcgplayer'])
})

test('a gallery outage keeps main prices usable and retries only the failed set', async t => {
  let offline = true
  const fetch = t.mock.method(global, 'fetch', async url => {
    const main = new URL(url).searchParams.get('q') === 'set.id:swsh9'
    if (!main && offline) return new Response(null, { status: 429 })
    const id = main ? 'swsh9-1' : 'swsh9tg-TG01'
    return Response.json({ data: [{ id, cardmarket: { prices: { avg30: 1 } } }], totalCount: 1 })
  })
  const partial = await pricesFor('swsh9')
  assert.equal(partial.status, 200)
  const { prices } = await partial.json()
  assert.deepEqual(prices['swsh9-1'], { avg30Eur: 1 })
  assert.deepEqual(prices['swsh9tg-TG01'], snapshot.swsh9tg['swsh9tg-TG01'])
  offline = false
  const full = await pricesFor('swsh9')
  assert.deepEqual((await full.json()).prices['swsh9tg-TG01'], { avg30Eur: 1 })
  assert.equal(fetch.mock.callCount(), 3)
})

test('a provider outage yields dated prices with a short retry interval', async t => {
  t.mock.method(global, 'fetch', async () => new Response(null, { status: 429 }))
  const response = await pricesFor('base2')
  assert.deepEqual(await response.json(), { setId: 'base2', prices: snapshot.base2 })
  assert.match(response.headers.get('cache-control'), /max-age=60\b/)
})

test('duplicate price pages recover the final cards using reverse order', async t => {
  const fetch = t.mock.method(global, 'fetch', async url => {
    const reverse = new URL(url).searchParams.get('orderBy') === '-number'
    const id = reverse ? 'sv1-2' : 'sv1-1'
    const data = [{ id, cardmarket: { prices: { avg30: 1 } } }]
    return Response.json({ data, pageSize: 1, totalCount: 2 })
  })
  const prices = await getPricesForSet('sv1')
  assert.deepEqual(Object.keys(prices).sort(), ['sv1-1', 'sv1-2'])
  assert.equal(fetch.mock.callCount(), 3)
})

test('if both orders repeat the same page, only missing IDs are looked up', async t => {
  const { me2pt5 } = require('../lib/pokemontcg/pool-snapshot.json').sets
  const first = me2pt5.slice(0, 250)
  const missing = me2pt5.slice(250)
  const fetch = t.mock.method(global, 'fetch', async url => {
    const q = new URL(url).searchParams.get('q')
    if (q === 'set.id:me2pt5') {
      return Response.json({ data: first, pageSize: 250, totalCount: me2pt5.length })
    }
    assert.equal(q, missing.map(card => `id:${card.id}`).join(' OR '))
    const data = missing.map(({ id }) => ({ id, cardmarket: { prices: { avg30: 2 } } }))
    return Response.json({ data, totalCount: data.length })
  })
  const prices = await getPricesForSet('me2pt5')
  assert.equal(fetch.mock.callCount(), 4)
  assert.deepEqual(Object.keys(prices), missing.map(card => card.id))
})

test('Base Set, Ascended Heroes and Delta Reign have offline prices for each number', async t => {
  const fetch = t.mock.method(global, 'fetch', async () => { throw Error('offline') })
  const { sets } = require('../lib/pokemontcg/pool-snapshot.json')
  for (const id of ['base1', 'me2pt5', 'me6']) {
    const { prices } = await (await pricesFor(id, '?snapshot')).json()
    for (const card of sets[id]) {
      const price = prices[card.id]
      assert.ok(price?.avg30Eur || price?.marketUsd, card.id)
    }
  }
  assert.equal(fetch.mock.callCount(), 0)
})

test('TCGdex refreshes only the selected prints, deduplicates pulls, and falls back per card', async t => {
  const fetch = t.mock.method(global, 'fetch', async url => {
    if (url.endsWith('me06-002')) return new Response(null, { status: 503 })
    return Response.json({ id: 'me06-001', pricing: { cardmarket: { unit: 'EUR', avg30: 1.34 } } })
  })
  const query = '?cards=me6-1,me6-1,me6-2'
  const { prices } = await (await pricesFor('me6', query)).json()
  assert.deepEqual(prices, { 'me6-1': { avg30Eur: 1.34 }, 'me6-2': snapshot.me6['me6-2'] })
  assert.equal(fetch.mock.callCount(), 2)
  assert.equal(fetch.mock.calls[0].arguments[0], 'https://api.tcgdex.net/v2/en/cards/me06-001')
  for (const bad of ['base1-1', 'constructor', 'me6-999', 'me6-1,me2pt5-2',
    Array.from({ length: 16 }, (_, i) => 'me6-' + (i + 1)).join(',')]) {
    assert.equal((await pricesFor('me6', '?cards=' + bad)).status, 400)
  }
  assert.equal(fetch.mock.callCount(), 2)
})
