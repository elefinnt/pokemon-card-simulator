const { test } = require('node:test')
const assert = require('node:assert/strict')
const { createRequire } = require('node:module')
const { AUTH_SIGN_IN_PATH, requestOAuthRedirect, signInReturnTo } = require('../lib/oauth-sign-in.ts')

test('a fresh guest can retry Google sign-in, recover from cancellation, and return to the original pack', async (t) => {
  const authRequire = createRequire(require.resolve('next-auth'))
  const { Auth, customFetch } = authRequire('@auth/core')
  const Google = require('next-auth/providers/google').default
  const origin = 'http://localhost:3100'
  const googleOrigin = 'https://accounts.google.com'
  const authorizationEndpoint = `${googleOrigin}/o/oauth2/v2/auth`
  const tokenEndpoint = 'https://oauth2.googleapis.com/token'
  const userinfoEndpoint = 'https://openidconnect.googleapis.com/v1/userinfo'
  const returnTo = `${origin}/pack/ascended-heroes?ref=test`
  const { generateKeyPair, SignJWT } = authRequire('jose')
  const { privateKey } = await generateKeyPair('RS256')
  const idToken = await new SignJWT({ sub: 'oauth-test-user', name: 'OAuth Test User' })
    .setProtectedHeader({ alg: 'RS256' })
    .setIssuer(googleOrigin)
    .setAudience('test-google-app')
    .setIssuedAt()
    .setExpirationTime('5m')
    .sign(privateKey)
  const config = {
    basePath: '/api/auth',
    trustHost: true,
    secret: 'local-oauth-test-secret',
    pages: { signIn: AUTH_SIGN_IN_PATH, error: AUTH_SIGN_IN_PATH },
    providers: [Google({
      clientId: 'test-google-app',
      clientSecret: 'test-google-secret',
      [customFetch]: async (url, init) => {
        if (url.toString() === tokenEndpoint) {
          assert.equal(init.body.get('code'), 'test-code')
          assert.ok(init.body.get('code_verifier'))
          return Response.json({ access_token: 'test-access-token', token_type: 'Bearer', id_token: idToken })
        }
        assert.equal(url.toString(), `${googleOrigin}/.well-known/openid-configuration`)
        return Response.json({
          issuer: googleOrigin,
          authorization_endpoint: authorizationEndpoint,
          token_endpoint: tokenEndpoint,
          userinfo_endpoint: userinfoEndpoint,
          code_challenge_methods_supported: ['S256'],
        })
      },
    })],
    logger: { error() {} },
  }

  const cookies = new Map()
  async function send(path, init) {
    const headers = new Headers(init?.headers)
    if (cookies.size) headers.set('Cookie', [...cookies.values()].join('; '))
    const response = await Auth(new Request(new URL(path, origin), { ...init, headers }), config)
    for (const cookie of response.headers.getSetCookie()) {
      const pair = cookie.split(';')[0]
      cookies.set(pair.split('=')[0], pair)
    }
    return response
  }

  let failNextRedirect = true
  t.mock.method(global, 'fetch', async (path, init) => {
    if (path === '/api/auth/signin/google' && failNextRedirect) {
      failNextRedirect = false
      return new Response(null, { status: 503 })
    }
    return send(path, init)
  })

  assert.equal(await (await send('/api/auth/session')).json(), null)
  const start = () => requestOAuthRedirect('google', returnTo, origin, new AbortController().signal)
  assert.deepEqual(await start(), { error: 'redirect_request_failed' })
  const redirected = await start()
  const url = new URL(redirected.url)
  assert.equal(url.origin + url.pathname, authorizationEndpoint)
  assert.equal(url.searchParams.get('redirect_uri'), `${origin}/api/auth/callback/google`)
  assert.ok(url.searchParams.get('code_challenge'))

  const cancelled = await send('/api/auth/callback/google?error=access_denied')
  const retryPage = new URL(cancelled.headers.get('Location'))
  assert.equal(retryPage.pathname, AUTH_SIGN_IN_PATH)
  assert.equal(retryPage.searchParams.get('error'), 'OAuthCallbackError')
  assert.equal(await (await send('/api/auth/session')).json(), null)
  assert.equal(new URL((await start()).url).origin, googleOrigin)
  const signedIn = await send('/api/auth/callback/google?code=test-code')
  assert.equal(signedIn.headers.get('Location'), returnTo)
  assert.equal((await (await send('/api/auth/session')).json()).user.name, 'OAuth Test User')
})

test('sign-in retry keeps the original pack URL and rejects external redirects', () => {
  const origin = 'https://packrip.org'
  assert.equal(signInReturnTo('/pack/ascended-heroes?ref=test#cards', origin), `${origin}/pack/ascended-heroes?ref=test#cards`)
  assert.equal(signInReturnTo('//outside.example/path', origin), '/')
  assert.equal(signInReturnTo(`blob:${origin}/id`, origin), '/')
  assert.equal(signInReturnTo(AUTH_SIGN_IN_PATH, origin), '/')
})
