const { test } = require('node:test')
const assert = require('node:assert/strict')
const { createElement } = require('react')
const { renderToStaticMarkup } = require('react-dom/server')
const { SessionProvider } = require('next-auth/react')
const { ProfilePageContent } = require('../components/profile/profile-page-content.tsx')

function profile(session) {
  return renderToStaticMarkup(
    createElement(SessionProvider, { session }, createElement(ProfilePageContent)),
  )
}

test('signed-in profile links directly to the full collection alongside the editor tabs', () => {
  const page = profile({ user: { id: 'collector' } })
  assert.match(page, /<a [^>]*href="\/collection"[^>]*>.*Collection<\/a>/)
  for (const label of ['Details', 'Showcase', 'Account']) {
    assert.ok(page.includes(`${label}</button>`))
  }
  assert.doesNotMatch(profile(null), /href="\/collection"/)
})
