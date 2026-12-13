import NextAuth from 'next-auth'
import type { Provider } from 'next-auth/providers'
import Discord from 'next-auth/providers/discord'
import Google from 'next-auth/providers/google'
import { DrizzleAdapter } from '@auth/drizzle-adapter'
import { after } from 'next/server'
import { db } from '@/db'
import { AUTH_SIGN_IN_PATH } from '@/lib/oauth-sign-in'
import { getPostHogClient } from '@/lib/posthog-server'

/**
 * Build the enabled provider list. Discord is always on; Google switches on
 * only when its env vars are present, so the app runs fine before those
 * credentials are wired up. The sign-in UI reads the live provider list (via
 * `getProviders()`) and hides anything not configured.
 */
function buildProviders(): Provider[] {
  const providers: Provider[] = [
    Discord({
      // Discord includes this issuer in OAuth callbacks (RFC 9207).
      issuer: 'https://discord.com',
      clientId: process.env.AUTH_DISCORD_ID,
      clientSecret: process.env.AUTH_DISCORD_SECRET,
      // Link to an existing account with the same verified email (see note on
      // the Google provider below).
      allowDangerousEmailAccountLinking: true,
    }),
  ]

  if (process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET) {
    providers.push(
      Google({
        clientId: process.env.AUTH_GOOGLE_ID,
        clientSecret: process.env.AUTH_GOOGLE_SECRET,
        // Attach to an existing user when the email matches, instead of failing
        // with OAuthAccountNotLinked. Safe because Discord and Google both
        // verify email ownership.
        allowDangerousEmailAccountLinking: true,
      }),
    )
  }

  return providers
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  trustHost: true,
  adapter: db ? DrizzleAdapter(db) : undefined,
  providers: buildProviders(),
  pages: {
    signIn: AUTH_SIGN_IN_PATH,
    error: AUTH_SIGN_IN_PATH,
  },
  session: {
    strategy: db ? 'database' : 'jwt',
  },
  callbacks: {
    session({ session, user, token }) {
      if (session.user) {
        session.user.id = user?.id ?? token.sub ?? ''
      }
      return session
    },
  },
  events: {
    signIn({ user, account, isNewUser }) {
      const distinctId = user.id
      if (!distinctId || !account || !process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN) return

      const properties = { provider: account.provider, is_new_user: isNewUser === true }
      after(async () => {
        try {
          const posthog = getPostHogClient()
          // Auth.js can fire createUser when linking a provider to an existing account.
          if (isNewUser) posthog.capture({ distinctId, event: 'account_created', properties })
          posthog.capture({ distinctId, event: 'sign_in_completed', properties })
          await posthog.flush()
        } catch (error) {
          console.error('Could not record sign-in analytics:', error)
        }
      })
    },
  },
})
