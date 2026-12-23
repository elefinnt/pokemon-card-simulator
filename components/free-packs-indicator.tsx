'use client'

import { Gift, Sparkles } from 'lucide-react'
import type { FreePackState } from '@/lib/free-packs'

/**
 * Small status pill shown to signed-out visitors on the sealed-pack screen.
 * Counts down their free opens and highlights the final pack.
 */
export function FreePacksIndicator({ state }: { state: FreePackState }) {
  if (state.isLastFree) {
    return (
      <span className="mt-4 inline-flex items-center gap-1.5 rounded-full border border-primary/40 bg-primary/10 px-3 py-1 text-xs font-bold text-primary">
        <Sparkles className="size-3.5" />
        Last free pack
      </span>
    )
  }

  return (
    <span className="mt-4 inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1 text-xs font-semibold text-muted-foreground">
      <Gift className="size-3.5 text-primary" />
      {state.remaining} free packs left
    </span>
  )
}
