export const AUTH_SIGN_IN_PATH = '/auth/sign-in'

const ATTEMPT_KEY = 'packrip.signInAttempt.v1'
const ATTEMPT_MAX_AGE = 15 * 60_000
const AUTH_ERRORS = new Set([
  'AccessDenied',
  'Configuration',
  'MissingCSRF',
  'OAuthAccountNotLinked',
  'OAuthCallbackError',
  'OAuthSignInError',
])

type SignInAttempt = {
  provider: string
  source?: string
  returnTo: string
  startedAt: number
  failureReported?: boolean
}

export function authErrorCode(value: string): string {
  return AUTH_ERRORS.has(value) ? value : 'unknown'
}

export function signInReturnTo(value: string | undefined, origin: string): string {
  if (!value) return '/'
  try {
    const url = new URL(value, origin)
    if (
      url.origin === origin &&
      (url.protocol === 'http:' || url.protocol === 'https:') &&
      url.pathname !== AUTH_SIGN_IN_PATH &&
      !url.pathname.startsWith('/api/auth/')
    ) {
      return `${url.origin}${url.pathname}${url.search}${url.hash}`
    }
  } catch {
    // Fall back to the homepage if the original destination cannot be used.
  }
  return '/'
}

export function readSignInAttempt(): SignInAttempt | null {
  try {
    const saved = window.sessionStorage.getItem(ATTEMPT_KEY)
    if (!saved) return null
    const attempt: SignInAttempt = JSON.parse(saved)
    if (Date.now() - attempt.startedAt <= ATTEMPT_MAX_AGE) return attempt
  } catch {
    // Sign-in still works when browser storage is unavailable.
  }
  return null
}

export function storeSignInAttempt(
  attempt: Omit<SignInAttempt, 'startedAt'> & { startedAt?: number },
): void {
  try {
    const startedAt = attempt.startedAt ?? Date.now()
    window.sessionStorage.setItem(ATTEMPT_KEY, JSON.stringify({ ...attempt, startedAt }))
  } catch {
    // The auth callback still works without the retry context.
  }
}

export function clearSignInAttempt(): void {
  try {
    window.sessionStorage.removeItem(ATTEMPT_KEY)
  } catch {
    // Browser storage may be unavailable.
  }
}

type OAuthStart = { url: string } | { error: string }

// Request Auth.js's redirect URL so the caller can handle a failed start in place.
export async function requestOAuthRedirect(
  provider: string,
  returnTo: string,
  origin: string,
  signal: AbortSignal,
): Promise<OAuthStart> {
  const csrfResponse = await fetch('/api/auth/csrf', { signal })
  if (!csrfResponse.ok) return { error: 'csrf_request_failed' }
  const { csrfToken } = await csrfResponse.json()
  if (typeof csrfToken !== 'string' || !csrfToken) return { error: 'csrf_token_missing' }

  const response = await fetch(`/api/auth/signin/${encodeURIComponent(provider)}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'X-Auth-Return-Redirect': '1',
    },
    body: new URLSearchParams({ csrfToken, callbackUrl: returnTo }),
    signal,
  })
  if (!response.ok) return { error: 'redirect_request_failed' }

  const { url } = await response.json()
  if (typeof url !== 'string') return { error: 'redirect_missing' }

  const destination = new URL(url, origin)
  if (destination.origin === origin) {
    const error = destination.searchParams.get('error')
    return { error: error ? authErrorCode(error) : 'redirect_missing' }
  }
  if (destination.protocol !== 'https:') return { error: 'redirect_invalid' }
  return { url: destination.href }
}
