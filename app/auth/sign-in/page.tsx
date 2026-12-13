import type { Metadata } from 'next'
import Link from 'next/link'
import { SignInOptions } from '@/components/auth/sign-in-options'
import { authErrorCode } from '@/lib/oauth-sign-in'

export const metadata: Metadata = {
  title: 'Sign in to PackRip',
  robots: { index: false, follow: false },
}

export default async function AuthSignInPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string | string[]; callbackUrl?: string | string[] }>
}) {
  const params = await searchParams
  const error = typeof params.error === 'string' ? authErrorCode(params.error) : undefined
  const callbackUrl = typeof params.callbackUrl === 'string' ? params.callbackUrl : undefined

  return (
    <main className="mx-auto mt-16 w-[calc(100%-2rem)] max-w-sm rounded-2xl border border-border bg-card p-6 text-center">
      <h1 className="mb-5 font-display text-xl font-extrabold text-foreground">Sign in to PackRip</h1>
      <SignInOptions recovery={{ error, callbackUrl }} />
      <Link href="/" className="mt-5 inline-block text-sm font-semibold text-muted-foreground underline-offset-4 hover:underline">
        Back to PackRip
      </Link>
    </main>
  )
}
