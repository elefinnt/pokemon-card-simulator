'use client'

import { useState } from 'react'
import type { PokemonCard } from '@/lib/pokemon'
import type { SetPrices } from '@/lib/pokemontcg/types'
import type { PackDef } from '@/lib/packs'
import type { PackType } from '@/lib/god-pack'
import { TIER_META } from '@/lib/rarity'
import { PokeCardFace } from './poke-card'
import { GodPackBanner } from './god-pack-banner'
import { CardZoomModal } from './card-zoom-modal'
import { CardPrices } from './card-prices'
import { SignInPrompt } from './sign-in-prompt'
import { isFirstCopyInPack } from '@/lib/collection-new'
import { NewCardBadge } from './new-card-badge'
import { PulledCardsActions } from './pulled-cards-actions'

const TIER_ORDER = ['ultra', 'rare', 'uncommon', 'common'] as const

/** Sign-in nudge shown to guests on the post-open summary. */
export interface GuestGate {
  remaining: number
  exhausted: boolean
  /** Whether the pack just opened used boosted odds (the last free pack). */
  boosted: boolean
}

export function PulledCardsGrid({
  cards,
  prices,
  pack,
  bestTier,
  packType = 'normal',
  newCardIds,
  guestGate,
  onOpenAnother,
  onChangePack,
  onViewCollection,
}: {
  cards: PokemonCard[]
  prices: SetPrices | null
  pack: PackDef
  bestTier: PokemonCard['tier']
  packType?: PackType
  newCardIds?: Set<string>
  guestGate?: GuestGate
  onOpenAnother: () => void
  onChangePack: () => void
  onViewCollection?: () => void
}) {
  const [active, setActive] = useState<PokemonCard | null>(null)
  const bestMeta = TIER_META[bestTier]
  const hasPrices = prices !== null && cards.some(card => prices[card.id])

  // Sort so the good pulls come first. Keep the pack index so a second
  // copy of a new card does not also get the New badge.
  const sorted = cards
    .map((card, packIndex) => ({ card, packIndex }))
    .sort(
      (a, b) => TIER_ORDER.indexOf(a.card.tier) - TIER_ORDER.indexOf(b.card.tier),
    )

  return (
    <div className="flex w-full flex-col items-center gap-6 max-md:pb-40">
      <GodPackBanner packType={packType} setId={pack.id} />
      <div className="text-center">
        <p className="text-sm font-medium uppercase tracking-widest text-muted-foreground">
          {pack.name} · {cards.length} cards
        </p>
        <h2 className="mt-1 font-display text-2xl font-extrabold text-foreground">
          Your Pulls
        </h2>
        <span
          className="mt-2 inline-block rounded-full border px-3 py-1 text-sm font-semibold"
          style={{
            color: bestMeta.color,
            borderColor: `${bestMeta.color}55`,
            background: `${bestMeta.color}18`,
          }}
        >
          Best pull: {bestMeta.label}
        </span>
      </div>

      {guestGate && (
        <SignInPrompt
          variant="banner"
          className="w-full max-w-2xl"
          title={guestGateTitle(guestGate)}
          description={guestGateDescription(guestGate)}
        />
      )}

      <p className="text-center text-xs text-muted-foreground" aria-live="polite">
        {prices === null
          ? 'Loading prices…'
          : hasPrices
            ? 'Cardmarket 30-day average (EUR) · TCGplayer market (USD)'
            : 'Prices unavailable for these pulls'}
      </p>
      <div className="grid w-full grid-cols-3 items-start gap-x-3 gap-y-6 sm:grid-cols-4 md:grid-cols-5">
        {sorted.map(({ card, packIndex }, i) => (
          <button
            key={card.id + i}
            type="button"
            onClick={() => setActive(card)}
            className="relative animate-card-in rounded-xl transition-transform duration-200 hover:-translate-y-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            style={{ animationDelay: `${i * 45}ms` }}
          >
            {isFirstCopyInPack(newCardIds, cards, packIndex) && (
              <NewCardBadge className="-top-2" />
            )}
            <span className="sr-only">View </span>
            <div className="relative">
              <PokeCardFace card={card} showShine={card.tier === 'ultra'} />
              {card.reverseHolo && (
                <span className="absolute inset-x-0 bottom-1 mx-auto w-fit rounded-full bg-black/80 px-2 py-0.5 text-[10px] font-semibold text-white">
                  {prices?.[card.id]?.reverseLabel ?? 'Reverse holo'}
                </span>
              )}
            </div>
            {hasPrices && <CardPrices card={card} prices={prices} compact />}
          </button>
        ))}
      </div>

      <PulledCardsActions
        packName={pack.name}
        onOpenAnother={onOpenAnother}
        onChangePack={onChangePack}
        onViewCollection={onViewCollection}
      />

      <CardZoomModal card={active} prices={prices} onClose={() => setActive(null)} />
    </div>
  )
}

function guestGateTitle(gate: GuestGate): string {
  if (gate.boosted) return 'Nice pull! Save it before it disappears'
  if (gate.exhausted) return 'That was your last free pack'
  return 'Keep your pulls forever'
}

function guestGateDescription(gate: GuestGate): string {
  if (gate.exhausted) {
    return 'Guest pulls vanish when you leave. Sign in free for unlimited packs and to save these cards to your collection.'
  }
  const left = `${gate.remaining} free ${gate.remaining === 1 ? 'pack' : 'packs'} left`
  return `Guest pulls aren't saved. Sign in free for unlimited packs and to keep these cards — ${left}.`
}
