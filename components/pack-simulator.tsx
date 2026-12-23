'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { usePathname } from 'next/navigation'
import { useSession } from 'next-auth/react'
import { ArrowLeft, AlertCircle, LibraryBig } from 'lucide-react'
import posthog from 'posthog-js'
import { findPackBySlug, type PackDef } from '@/lib/packs'
import {
  collectionPath,
  collectionSetFromSearch,
  packPath,
  packSlugFromPath,
  pathForView,
  viewForPath,
} from '@/lib/nav'
import { firstCopyIds } from '@/lib/collection-new'
import type { OpenedPack } from '@/lib/pokemon'
import { useSetPrices } from './use-set-prices'
import { useCollection } from '@/lib/collection'
import { useFreePacks, recordFreePackOpened } from '@/lib/free-packs'
import { openFreeTrial } from '@/lib/free-trial-dialog'
import { maybeShowFeedbackNudge } from '@/lib/feedback-prompt'
import { prefetchPool } from '@/lib/prefetch-pool'
import { useTrades } from '@/lib/trades'
import { PackBrowser } from './home/pack-browser'
import { BoosterPack } from './booster-pack'
import { PackDetails } from './pack-details'
import { CardReveal } from './card-reveal'
import { PulledCardsGrid } from './pulled-cards-grid'
import { CollectionView } from './collection-view'
import { CollectionStatus } from './collection-status'
import { CommunityFeed } from './community/community-feed'
import { FriendsView } from './friends/friends-view'
import { SignInPrompt } from './sign-in-prompt'
import { FreePacksIndicator } from './free-packs-indicator'
import { ViewTabs, type View } from './view-tabs'
import { Button } from '@/components/ui/button'
import { primeAudio } from '@/lib/sounds'

type Stage = 'select' | 'sealed' | 'revealing' | 'summary'

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Parse an /api/open response, surfacing the server's error message. */
async function readOpenedPack(res: Response): Promise<OpenedPack> {
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: string } | null
    throw new Error(body?.error ?? `status ${res.status}`)
  }
  return (await res.json()) as OpenedPack
}

export function PackSimulator({
  packs,
  initialPack = null,
  initialView = 'packs',
  initialCollectionSet,
}: {
  packs: PackDef[]
  /** Pre-selected pack when the visitor lands on a /pack/[slug] page. */
  initialPack?: PackDef | null
  /** Active tab when the visitor lands on a tab route like /community. */
  initialView?: View
  /** Pack id from `/collection?set=` so the binder can open filtered. */
  initialCollectionSet?: string
}) {
  const [view, setView] = useState<View>(initialView)
  const [stage, setStage] = useState<Stage>(initialPack ? 'sealed' : 'select')
  const [pack, setPack] = useState<PackDef | null>(initialPack)
  const [opened, setOpened] = useState<OpenedPack | null>(null)
  const [ripping, setRipping] = useState(false)
  const prices = useSetPrices(
    opened?.setId ?? (ripping ? pack?.id : undefined),
    opened?.cards.map(card => card.id).join(','),
    opened?.prices,
  )
  const [error, setError] = useState<string | null>(null)
  const [lastBoosted, setLastBoosted] = useState(false)
  const [newCardIds, setNewCardIds] = useState<Set<string>>(new Set())
  const [collectionSetId, setCollectionSetId] = useState<string | null>(
    () => initialCollectionSet ?? null,
  )
  const {
    data: collection,
    record,
    reset,
    refresh: refreshCollection,
    isAuthenticated,
    hasRemoteCollection,
  } = useCollection()
  const { status: authStatus } = useSession()
  const free = useFreePacks()
  const isGuest = authStatus === 'unauthenticated'
  const guestLimitReached = isGuest && free.exhausted
  const { data: trades } = useTrades()
  const pathname = usePathname()

  // Latest state snapshot for the URL-sync effect, so it can depend on the
  // pathname alone and only fire on actual navigations.
  const stateRef = useRef({ pack, stage })
  stateRef.current = { pack, stage }
  const ownedIdsRef = useRef<Set<string>>(new Set())

  useEffect(() => {
    const ids = Object.keys(collection.cards)
    if (ids.length === 0) {
      ownedIdsRef.current = new Set()
      return
    }
    for (const id of ids) ownedIdsRef.current.add(id)
  }, [collection.cards])

  /** Push a new URL without a server round-trip. Next.js picks this up and
   *  PostHog records it as a $pageview, giving us journey tracking for free. */
  const navigate = useCallback((path: string) => {
    const next = new URL(path, window.location.origin)
    const current = window.location.pathname + window.location.search
    const target = next.pathname + next.search
    if (current !== target) {
      window.history.pushState(null, '', target)
      // pushState keeps the previous scroll position, which strands visitors
      // mid-page on the new view — treat it like a real page load instead.
      window.scrollTo(0, 0)
    }
  }, [])

  // Keep component state in sync with the URL (browser back/forward).
  useEffect(() => {
    const current = stateRef.current
    const slug = packSlugFromPath(pathname)
    if (slug) {
      const target = findPackBySlug(packs, slug)
      if (!target) return
      if (current.pack?.slug !== target.slug || current.stage === 'select') {
        setPack(target)
        setOpened(null)
        setError(null)
        setStage('sealed')
      }
    } else {
      if (current.stage !== 'select') {
        setStage('select')
        setOpened(null)
      }
      setView(viewForPath(pathname))
      if (pathname === '/collection') {
        setCollectionSetId(collectionSetFromSearch(window.location.search))
      }
    }
  }, [pathname, packs])

  useEffect(() => {
    if (authStatus === 'unauthenticated' && view === 'friends') {
      setView('packs')
      window.history.replaceState(null, '', pathForView('packs'))
    }
  }, [authStatus, view])

  // After the last free pack is revealed, prompt the guest to sign up. A short
  // delay lets the pulls land on screen before the modal covers them.
  useEffect(() => {
    if (authStatus !== 'unauthenticated' || !free.exhausted) return
    if (stage !== 'summary') return
    const id = window.setTimeout(() => openFreeTrial('last_pack'), 800)
    return () => window.clearTimeout(id)
  }, [authStatus, free.exhausted, stage])

  // After a couple of opens, offer a quiet feedback nudge. Skip the last free
  // pack so it never stacks on the sign-up modal.
  useEffect(() => {
    if (stage !== 'summary') return
    if (authStatus === 'unauthenticated' && free.exhausted) return
    const opened = Math.max(collection.totalPacksOpened, free.used)
    const id = window.setTimeout(() => maybeShowFeedbackNudge(opened), 1800)
    return () => window.clearTimeout(id)
  }, [stage, authStatus, free.exhausted, free.used, collection.totalPacksOpened])

  // Returning guests who've already spent their allowance, or anyone who tries
  // to rip another pack after dismissing the summary prompt.
  useEffect(() => {
    if (authStatus !== 'unauthenticated' || !free.exhausted) return
    if (stage !== 'sealed') return
    openFreeTrial('open_attempt')
  }, [authStatus, free.exhausted, stage])

  const changeView = useCallback(
    (v: View) => {
      posthog.capture('tab_changed', { tab: v })
      setView(v)
      if (v === 'collection') {
        setCollectionSetId(null)
        if (isAuthenticated) void refreshCollection().catch(() => {})
      }
      navigate(pathForView(v))
    },
    [navigate, isAuthenticated, refreshCollection],
  )

  const changeCollectionFilter = useCallback((setId: string) => {
    const next = setId === 'all' ? null : setId
    setCollectionSetId(next)
    const path = collectionPath(next)
    const current = window.location.pathname + window.location.search
    if (current !== path) {
      window.history.replaceState(null, '', path)
    }
  }, [])

  const backToSelect = useCallback(() => {
    setStage('select')
    setOpened(null)
    setView('packs')
    navigate(pathForView('packs'))
  }, [navigate])

  const goToCollection = useCallback(() => {
    const setId = pack?.id ?? null
    setStage('select')
    setOpened(null)
    setView('collection')
    setCollectionSetId(setId)
    if (isAuthenticated) void refreshCollection().catch(() => {})
    navigate(collectionPath(setId))
  }, [navigate, pack, isAuthenticated, refreshCollection])

  const selectPack = useCallback(
    (p: PackDef) => {
      posthog.capture('pack_selected', {
        set_id: p.id,
        pack_slug: p.slug,
        pack_name: p.name,
        series: p.series,
      })
      setPack(p)
      setOpened(null)
      setError(null)
      setStage('sealed')
      navigate(packPath(p.slug))
    },
    [navigate],
  )

  // Warm the card pool as soon as a pack is selected (hover on the tile may
  // already have started this). Runs for guests too so it's ready the moment
  // they sign in and rip.
  useEffect(() => {
    if (!pack || stage !== 'sealed') return
    void prefetchPool(pack.id)
  }, [pack, stage])

  const rip = useCallback(async () => {
    if (!pack || ripping || guestLimitReached || (!isAuthenticated && !isGuest)) return
    primeAudio()
    setRipping(true)
    setError(null)
    const started = Date.now()
    // The final free pack rolls with boosted odds to reward signing in.
    const boosted = isGuest && free.isLastFree
    const preOwned = new Set(ownedIdsRef.current)
    try {
      const res = isAuthenticated
        ? await fetch(`/api/open/${pack.id}`, { method: 'POST' })
        : await fetch(`/api/open/${pack.id}${boosted ? '?boost=1' : ''}`)
      const data = await readOpenedPack(res)
      const fresh = firstCopyIds(preOwned, data.cards.map((c) => c.id))
      setNewCardIds(fresh)
      for (const id of data.cards.map((c) => c.id)) ownedIdsRef.current.add(id)
      await delay(Math.max(0, 1200 - (Date.now() - started)))
      // Signed-in analytics are captured server-side as `pack_opened`; guests
      // are tracked here since their opens never hit the authenticated route.
      record(data)
      if (isGuest) {
        recordFreePackOpened()
        posthog.capture('guest_pack_opened', {
          set_id: pack.id,
          pack_name: pack.name,
          boosted,
          best_tier: data.bestTier,
          free_packs_used: free.used + 1,
        })
      }
      setLastBoosted(boosted)
      setOpened(data)
      setStage('revealing')
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Could not reach the card server.'
      console.log('[rip] failed:', message)
      setError(message)
    } finally {
      setRipping(false)
    }
  }, [
    pack,
    ripping,
    record,
    isAuthenticated,
    isGuest,
    guestLimitReached,
    free.isLastFree,
    free.used,
  ])

  return (
    <div className={`mx-auto w-full max-w-6xl px-4 ${stage === 'sealed' ? '' : 'pb-20'}`}>
      {stage === 'select' && (
        <section>
          <div className="theme-hero mx-auto max-w-2xl pt-10 text-center sm:pt-16">
            <span className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1 text-xs font-semibold uppercase tracking-widest text-muted-foreground">
              Free &amp; Unlimited
            </span>
            <h1 className="mt-4 text-balance font-display text-4xl font-black leading-tight text-foreground sm:text-5xl">
              Sick of waiting to open{' '}
              <span className="text-primary">more packs?</span>
            </h1>
            <p className="mt-3 text-pretty text-muted-foreground">
              PackRip is a free, unlimited Pokémon pack opening simulator. Rip
              open as many booster packs as you like, chase the holos and hit
              that Ultra Rare — no waiting, no cost.
            </p>
            <CollectionStatus />
          </div>

          <div className="-mx-4 mt-8 flex overflow-x-auto px-4 [justify-content:safe_center] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <ViewTabs
              view={view}
              onChange={changeView}
              isAuthenticated={isAuthenticated}
              badges={{ friends: trades.incomingCount }}
            />
          </div>

          {view === 'packs' && (
            <div className="mt-8">
              <PackBrowser
                packs={packs}
                collection={collection}
                onSelect={selectPack}
                requiresSignIn={guestLimitReached}
              />
            </div>
          )}

          {view === 'collection' && (
            <div className="mt-8">
              <CollectionView
                packs={packs}
                collection={collection}
                onOpenPack={selectPack}
                onReset={reset}
                requiresSignIn={guestLimitReached}
                setFilter={collectionSetId ?? 'all'}
                onSetFilter={changeCollectionFilter}
              />
            </div>
          )}

          {view === 'community' && (
            <div className="mt-8">
              <CommunityFeed
                packs={packs}
                isAuthenticated={isAuthenticated}
                onAddFriends={
                  isAuthenticated ? () => setView('friends') : undefined
                }
              />
            </div>
          )}

          {view === 'friends' && (
            <div className="mt-8">
              <FriendsView requiresSignIn={!isAuthenticated} />
            </div>
          )}
        </section>
      )}

      {stage === 'sealed' && pack && (
        <section className="relative flex min-h-[calc(100svh-4.5rem)] flex-col items-center pb-5 pt-2 md:pt-5">
          <div className="mb-3 flex w-full items-center justify-between gap-2 md:absolute md:top-4 md:mb-0">
            <Button
              variant="ghost"
              onClick={backToSelect}
              className="text-muted-foreground"
            >
              <ArrowLeft className="size-4" />
              All packs
            </Button>
            <Button
              variant="ghost"
              onClick={goToCollection}
              className="text-muted-foreground"
            >
              <LibraryBig className="size-4" />
              Collection
            </Button>
          </div>

          <div className="my-auto flex w-full max-w-md flex-col items-center text-center">
            <div className="mb-6">
              <h1 className="text-balance font-display text-2xl font-extrabold text-foreground sm:text-3xl">
                {pack.name}
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                {pack.series} · {pack.year}
              </p>
            </div>

            <BoosterPack
              pack={pack}
              ripping={ripping}
              pending={authStatus === 'loading'}
              locked={guestLimitReached}
              onOpen={rip}
              onLockedClick={() => openFreeTrial('open_attempt')}
            />
            {error && (
              <div role="alert" className="mt-4 flex items-center gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-2 text-sm text-foreground">
                <AlertCircle className="size-4 shrink-0 text-primary" />
                {error}
              </div>
            )}
            <PackDetails
              pack={pack}
              collection={hasRemoteCollection ? collection : undefined}
            />
            {isGuest && !free.exhausted && <FreePacksIndicator state={free} />}
            {guestLimitReached && (
              <SignInPrompt
                variant="compact"
                className="mt-4"
                description="Sign in to keep opening packs and save your pulls."
              />
            )}
          </div>
        </section>
      )}

      {stage === 'revealing' && pack && opened && (
        <section className="flex flex-col items-center pt-6">
          <CardReveal
            cards={opened.cards}
            prices={prices}
            pack={pack}
            packType={opened.packType}
            newCardIds={newCardIds}
            onDone={() => setStage('summary')}
            onViewCollection={goToCollection}
          />
        </section>
      )}

      {stage === 'summary' && pack && opened && (
        <section className="pt-10">
          <PulledCardsGrid
            cards={opened.cards}
            prices={prices}
            pack={pack}
            bestTier={opened.bestTier}
            packType={opened.packType}
            newCardIds={newCardIds}
            guestGate={
              !isGuest
                ? undefined
                : {
                    remaining: free.remaining,
                    exhausted: free.exhausted,
                    boosted: lastBoosted,
                  }
            }
            onOpenAnother={() => {
              setOpened(null)
              setNewCardIds(new Set())
              setStage('sealed')
              // Same URL, new view — start at the top of the sealed pack.
              window.scrollTo(0, 0)
            }}
            onChangePack={backToSelect}
            onViewCollection={goToCollection}
          />
        </section>
      )}
    </div>
  )
}
