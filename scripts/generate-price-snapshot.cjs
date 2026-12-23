// Run with pnpm snapshot:prices, optionally passing just the set IDs to update.
const fs = require('node:fs')
const path = require('node:path')
const { setTimeout: delay } = require('node:timers/promises')
const { CURATED_SET_IDS, COMPANION_SET_IDS } = require('../lib/pack-overrides.ts')
const { getPricesForSet } = require('../lib/pokemontcg/prices.ts')
const { RateLimitError } = require('../lib/pokemontcg/client.ts')
const { getSnapshotForSet } = require('../lib/pokemontcg/snapshot.ts')
const { dexSets, dexCardId, dexPrices } = require('../lib/pokemontcg/tcgdex-prices.ts')

const output = path.join(__dirname, '../lib/pokemontcg/price-snapshot.json')
const snapshot = fs.existsSync(output) ? JSON.parse(fs.readFileSync(output, 'utf8')) : {}
const ids = [...CURATED_SET_IDS, ...COMPANION_SET_IDS]
const requested = process.argv.slice(2)
const pending = requested.length ? [...new Set(requested)].filter(id => ids.includes(id)) : [...ids]
if (!pending.length) throw new Error('No matching sets')

if (fs.existsSync('.env')) process.loadEnvFile('.env')
const key = process.env.POKEMONTCG_API_KEY
const authenticated = key && key !== 'your_key_here'

async function dexGet(path) {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch('https://api.tcgdex.net/v2/en/' + path, {
        signal: AbortSignal.timeout(15000),
      })
      if (res.ok) return await res.json()
      if (res.status === 404) return null
      if (res.status === 429) await delay(1000 * (Number(res.headers.get('retry-after')) || 30))
      throw new Error('TCGdex HTTP ' + res.status)
    } catch (err) {
      if (attempt >= 4) throw err
      await delay(1000 * 2 ** attempt)
    }
  }
}

function normalName(name) {
  return name.toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '').replace(/lvx$/, '')
}

async function dexSnapshot(setId) {
  const cards = getSnapshotForSet(setId) ?? (await dexGet('sets/' + dexSets[setId])).cards.map(c => ({
    id: setId + '-' + Number(c.localId), name: c.name,
  }))
  const queue = [...cards]
  const prices = {}
  async function fetchNext() {
    while (queue.length) {
      const { id, name } = queue.shift()
      const key = dexCardId(setId, id)
      try {
        const card = key && await dexGet('cards/' + key)
        if (card?.id !== key || !card || normalName(card.name) !== normalName(name)) {
          throw new Error('No matching TCGdex card for ' + name + ' (' + card?.name + ')')
        }
        const price = dexPrices(card)
        if (price) prices[id] = price
      } catch (err) {
        console.warn(id, err.message)
        process.exitCode = 1
      }
      await delay(125)
    }
  }
  await Promise.all(Array.from({ length: 4 }, fetchNext))
  return Object.fromEntries(cards.filter(c => prices[c.id]).map(c => [c.id, prices[c.id]]))
}

function save() {
  const ordered = Object.fromEntries(ids.filter(id => snapshot[id]).map(id => [id, snapshot[id]]))
  fs.writeFileSync(output, JSON.stringify(ordered) + '\n')
}

async function worker() {
  while (pending.length) {
    const id = pending.shift()
    try {
      const prices = dexSets[id] ? await dexSnapshot(id) : await getPricesForSet(id)
      const count = Object.keys(prices).length
      console.log(`${id} — ${count} priced cards`)
      // An outage or an empty response must not erase a usable snapshot.
      if (count) {
        snapshot[id] = { ...snapshot[id], ...prices }
        save()
      }
    } catch (error) {
      console.warn(`${id} — keeping previous prices (${error.message})`)
      process.exitCode = 1
      if (error instanceof RateLimitError) pending.length = 0
    }
    if (!authenticated && !dexSets[id]) await delay(3000)
  }
}

// Run one TCGdex set at a time to bound concurrent card lookups.
Promise.all(Array.from({ length: authenticated && !pending.some(id => dexSets[id]) ? 3 : 1 }, worker))
