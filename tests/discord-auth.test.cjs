const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const { createRequire } = require('node:module')
const ts = require('typescript')

function readAuthConfig({ env = process.env, after, posthog } = {}) {
  let config
  const compiled = ts.transpileModule(fs.readFileSync('auth.ts', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true },
  }).outputText
  vm.runInNewContext(compiled, {
    exports: {}, process: { env },
    require(name) {
      // Capture the application's real provider configuration without starting
      // Next.js or connecting to its database. Provider implementations remain real.
      if (name === 'next-auth') return { __esModule: true, default(options) { config = options; return {} } }
      if (name === '@/db') return { db: null }
      if (name === 'next/server' && after) return { after }
      if (name === '@/lib/posthog-server' && posthog) return { getPostHogClient: () => posthog }
      if (name === '@auth/drizzle-adapter') return { DrizzleAdapter() { throw new Error('Database access is not expected') } }
      return require(name)
    },
  })
  return config
}

test('Discord callback accepts the real issuer and rejects a different issuer or state', () => {
  const config = readAuthConfig()
  const provider = config.providers.find(provider => provider.id === 'discord')
  const server = { issuer: provider.options.issuer }
  const client = { client_id: 'regression-test-client' }
  const authRequire = createRequire(require.resolve('next-auth'))
  const coreRequire = createRequire(authRequire.resolve('@auth/core'))
  const { validateAuthResponse } = coreRequire('oauth4webapi')
  const params = new URLSearchParams({ code: 'test-code', state: 'test-state', iss: 'https://discord.com' })
  assert.equal(validateAuthResponse(server, client, params, 'test-state').get('code'), 'test-code')
  assert.throws(() => validateAuthResponse(server, client, new URLSearchParams({ code: 'test-code', state: 'test-state', iss: 'https://other.example' }), 'test-state'))
  assert.throws(() => validateAuthResponse(server, client, params, 'wrong-state'))
})

test('sign-in analytics count a new account only when Auth.js reports one', async () => {
  const events = []
  const scheduled = []
  const env = { NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN: 'test-token' }
  const config = readAuthConfig({
    env,
    after: (task) => scheduled.push(task),
    posthog: { capture: (event) => events.push(event), async flush() {} },
  })

  const account = { provider: 'google', access_token: 'never-send' }
  config.events.signIn({ user: { id: 'new-user', email: 'never-send@example.com' }, account, isNewUser: true })
  config.events.signIn({ user: { id: 'returning-user' }, account, isNewUser: false })
  assert.equal(events.length, 0)
  for (const task of scheduled) await task()
  assert.deepEqual(events.map(({ event, distinctId, properties }) => [event, distinctId, ...Object.entries(properties)]), [
    ['account_created', 'new-user', ['provider', 'google'], ['is_new_user', true]],
    ['sign_in_completed', 'new-user', ['provider', 'google'], ['is_new_user', true]],
    ['sign_in_completed', 'returning-user', ['provider', 'google'], ['is_new_user', false]],
  ])
})
