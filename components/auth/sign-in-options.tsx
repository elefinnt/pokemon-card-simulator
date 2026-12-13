'use client'

import { useEffect, useRef, useState } from 'react'
import { getProviders } from 'next-auth/react'
import { Loader2 } from 'lucide-react'
import posthog from 'posthog-js'
import { Button } from '@/components/ui/button'
import {
  readSignInAttempt,
  requestOAuthRedirect,
  signInReturnTo,
  storeSignInAttempt,
} from '@/lib/oauth-sign-in'
import { providerIcon } from './provider-icons'

type ClientProvider = {
  id: string
  name: string
  type: string
}

const isOAuthProvider = (p: ClientProvider) =>
  p.type === 'oauth' || p.type === 'oidc'

export function SignInOptions({
  analyticsSource,
  onStart,
  recovery,
}: {
  analyticsSource?: string
  onStart?: (providerId: string) => void
  recovery?: { error?: string; callbackUrl?: string }
} = {}) {
  const [providers, setProviders] = useState<ClientProvider[] | null>(null)
  const [providerRequest, setProviderRequest] = useState(0)
  const [pendingProvider, setPendingProvider] = useState<string | null>(null)
  const [message, setMessage] = useState(
    recovery?.error ? 'Sign-in didn’t finish. Choose a provider below to try again.' : null,
  )
  const pending = useRef<{ controller: AbortController; timer: number } | null>(null)
  const callbackError = recovery?.error
  const reportedCallbackError = useRef(false)

  useEffect(() => {
    let cancelled = false
    getProviders()
      .then((res) => {
        if (cancelled) return
        setProviders(res ? Object.values(res).filter(isOAuthProvider) : [])
      })
      .catch(() => {
        if (!cancelled) setProviders([])
      })
    return () => {
      cancelled = true
    }
  }, [providerRequest])

  useEffect(() => {
    function cancelPending() {
      if (!pending.current) return
      window.clearTimeout(pending.current.timer)
      pending.current.controller.abort()
      pending.current = null
    }

    function onPageShow(event: PageTransitionEvent) {
      if (!event.persisted) return
      cancelPending()
      setPendingProvider(null)
    }

    window.addEventListener('pageshow', onPageShow)
    return () => {
      window.removeEventListener('pageshow', onPageShow)
      cancelPending()
    }
  }, [])

  useEffect(() => {
    if (!callbackError || reportedCallbackError.current) return
    reportedCallbackError.current = true
    const attempt = readSignInAttempt()
    if (attempt?.failureReported) return
    if (attempt) storeSignInAttempt({ ...attempt, failureReported: true })
    posthog.capture('sign_in_failed', {
      provider: attempt?.provider,
      source: attempt?.source ?? 'auth_sign_in_page',
      stage: 'callback',
      reason: callbackError,
    })
  }, [callbackError])

  async function startOAuth(provider: ClientProvider) {
    if (pending.current) return

    const previous = recovery ? readSignInAttempt() : null
    const source = analyticsSource ?? previous?.source ?? (
      recovery ? 'auth_sign_in_page' : 'sign_in_dialog'
    )
    const returnTo = signInReturnTo(
      recovery ? recovery.callbackUrl ?? previous?.returnTo : window.location.href,
      window.location.origin,
    )
    const controller = new AbortController()
    const analytics = { provider: provider.id, source }

    function fail(reason: string) {
      if (controller.signal.aborted) return
      window.clearTimeout(timer)
      pending.current = null
      setPendingProvider(null)
      setMessage(`Couldn’t open ${provider.name} sign-in. Please try again.`)
      posthog.capture('sign_in_failed', { ...analytics, stage: 'start', reason })
    }

    const timer = window.setTimeout(() => {
      fail('redirect_timeout')
      controller.abort()
    }, 15_000)
    pending.current = { controller, timer }
    setPendingProvider(provider.id)
    setMessage(null)
    onStart?.(provider.id)
    posthog.capture('sign_in_started', analytics)
    posthog.capture('signed_in', {
      provider: provider.id,
      ...(analyticsSource ? { source: analyticsSource } : {}),
    })

    try {
      const result = await requestOAuthRedirect(
        provider.id, returnTo, window.location.origin, controller.signal,
      )
      if (controller.signal.aborted) return
      if ('error' in result) {
        fail(result.error)
        return
      }
      storeSignInAttempt({ ...analytics, returnTo })
      window.location.assign(result.url)
    } catch {
      fail('redirect_request_failed')
    }
  }

  return (
    <div className="flex flex-col gap-2.5">
      {message && (
        <p role="alert" className="text-center text-sm text-foreground">{message}</p>
      )}
      {providers === null && (
        <div role="status" className="flex items-center justify-center py-5">
          <Loader2 aria-hidden="true" className="size-5 animate-spin text-muted-foreground" />
          <span className="sr-only">Loading sign-in options</span>
        </div>
      )}
      {providers?.length === 0 && (
        <>
          <p role="status" className="text-center text-sm text-muted-foreground">Sign-in options couldn’t load.</p>
          <Button
            variant="outline"
            onClick={() => {
              setProviders(null)
              setProviderRequest((request) => request + 1)
            }}
          >
            Retry loading options
          </Button>
        </>
      )}
      {providers?.map((provider) => (
        <Button
          key={provider.id}
          variant="outline"
          disabled={pendingProvider !== null}
          aria-busy={pendingProvider === provider.id}
          onClick={() => void startOAuth(provider)}
          className="h-12 w-full touch-manipulation justify-center gap-2.5 rounded-xl text-base font-semibold"
        >
          {pendingProvider === provider.id ? (
            <><Loader2 aria-hidden="true" className="size-5 animate-spin" /> Opening {provider.name}…</>
          ) : (
            <>{providerIcon(provider.id, 'size-5')} Continue with {provider.name}</>
          )}
        </Button>
      ))}
    </div>
  )
}
