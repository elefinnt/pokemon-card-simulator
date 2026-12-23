const { test } = require('node:test')
const assert = require('node:assert/strict')
const { createElement } = require('react')
const { renderToStaticMarkup } = require('react-dom/server')
const { SessionProvider } = require('next-auth/react')
const { PathnameContext } = require('next/dist/shared/lib/hooks-client-context.shared-runtime')
const { default: HomePage } = require('../app/page.tsx')
const { default: PackPage } = require('../app/pack/[slug]/page.tsx')
const { FeedbackWidget } = require('../components/feedback/feedback-widget.tsx')
const collection = require('../lib/collection.ts')
const { emptyCollection } = require('../lib/collection-types.ts')
const { FREE_PACK_LIMIT } = require('../lib/free-packs-config.ts')

function renderAt(page, pathname, session) {
  return renderToStaticMarkup(
    createElement(PathnameContext.Provider, { value: pathname },
      createElement(SessionProvider, { session }, page, createElement(FeedbackWidget)),
    ),
  )
}

test('pack links and in-place navigation hide homepage extras and keep the site header', async t => {
  t.mock.method(global, 'fetch', async () => Response.json({ data: [] }))
  const home = await HomePage()
  const slug = 'ascended-heroes'
  const direct = await PackPage({ params: Promise.resolve({ slug }) })

  // Choosing a pack from home updates the pathname but keeps the home tree.
  for (const page of [home, direct]) {
    const pack = renderAt(page, `/pack/${slug}`)
    assert.match(pack, /<header/)
    assert.doesNotMatch(pack, /<footer|Common questions|aria-label="Send feedback"/)
  }

  const browsing = renderAt(home, '/')
  assert.match(browsing, /<footer/)
  assert.match(browsing, /Common questions/)
  assert.match(browsing, /aria-label="Send feedback"/)
  assert.match(renderAt(direct, '/collection'), /<footer/)
})

test('only confirmed guests see a remaining pack allowance', async t => {
  t.mock.method(global, 'fetch', async () => Response.json({ data: [] }))
  const slug = 'hidden-fates'
  const page = await PackPage({ params: Promise.resolve({ slug }) })
  const render = session => renderAt(page, `/pack/${slug}`, session)

  const pending = render(undefined)
  assert.doesNotMatch(pending, /free packs left|role="progressbar"/)
  assert.match(pending, /<button(?=[^>]*aria-label="Open the Hidden Fates booster pack")[^>]*disabled/)

  const guest = render(null)
  assert.ok(guest.includes(`${FREE_PACK_LIMIT} free packs left`))
  assert.doesNotMatch(guest, /You can try|role="progressbar"/)

  // A session alone does not indicate whether the binder is empty.
  const signedIn = render({ user: { id: 'collector' } })
  assert.doesNotMatch(signedIn, /free packs left|Sign in|You can try|role="progressbar"/)
})

test('signed-in progress counts unique cards across the pack and its companion set', async t => {
  t.mock.method(global, 'fetch', async () => Response.json({ data: [] }))
  const slug = 'hidden-fates'
  const page = await PackPage({ params: Promise.resolve({ slug }) })
  const render = () => renderAt(page, `/pack/${slug}`, { user: { id: 'collector' } })
  const data = emptyCollection()
  t.mock.method(collection, 'useCollection', () => ({
    isAuthenticated: true, hasRemoteCollection: true, data,
  }))
  assert.match(render(), /aria-valuetext="0 of 163 cards collected"/)

  // Older saved totals exclude the vault. Copies and unrelated sets do not count.
  data.sets.sm115 = { setId: 'sm115', poolTotal: 69, packsOpened: 2 }
  data.cards = {
    'sm115-1': { setId: 'sm115', count: 5 },
    'sma-SV1': { setId: 'sma', count: 3 },
    'base1-1': { setId: 'base1', count: 1 },
  }
  const pack = render()
  assert.match(pack, /role="progressbar"/)
  assert.match(pack, /aria-label="Hidden Fates collection"/)
  assert.match(pack, /aria-valuetext="2 of 163 cards collected"/)
  assert.match(pack, /1\.2%/)
  assert.doesNotMatch(pack, /free packs left|You can try|Sign in/)
})
