import type { PokemonCard } from '@/lib/pokemon'
import type { SetPrices } from '@/lib/pokemontcg/types'

const euros = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'EUR' })
const dollars = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'USD' })
const date = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
})

function updatedOn(value?: string) {
  if (!value) return
  const timestamp = Date.parse(value.replaceAll('/', '-'))
  if (Number.isFinite(timestamp)) return date.format(timestamp)
}

export function CardPrices({
  card,
  prices,
  compact = false,
}: {
  card: Pick<PokemonCard, 'id' | 'foil' | 'reverseHolo' | 'masterBall'>
  prices: SetPrices | null
  compact?: boolean
}) {
  // The Master Ball opener shares an ID with the ordinary printing.
  const entry = card.masterBall ? undefined : prices?.[card.id]
  const average = card.reverseHolo ? entry?.reverseAvg30Eur : entry?.avg30Eur
  const market = card.reverseHolo
    ? entry?.reverseMarketUsd
    : card.foil ? entry?.holoMarketUsd : entry?.marketUsd

  if (average === undefined && market === undefined) {
    return (
      <span className="mt-2 block text-xs text-muted-foreground">
        {prices === null ? 'Loading prices…' : 'Prices unavailable'}
      </span>
    )
  }

  const quotes = [
    {
      label: 'Cardmarket 30-day avg',
      short: '30d avg',
      amount: average === undefined ? undefined : euros.format(average),
      asOf: updatedOn(entry?.cardmarketUpdatedAt),
    },
    {
      label: 'TCGplayer market',
      short: 'Market',
      amount: market === undefined ? undefined : dollars.format(market),
      asOf: updatedOn(entry?.tcgplayerUpdatedAt),
    },
  ]

  return (
    <span className={compact
      ? 'mt-2 grid gap-0.5 text-[11px] sm:px-1 sm:text-xs'
      : 'mx-auto mt-2 grid w-full max-w-xs grid-cols-2 divide-x divide-border text-center'
    }>
      {quotes.map(({ label, short, amount, asOf }) => (
        <span
          key={label}
          className={compact
            ? 'flex flex-wrap items-baseline justify-between gap-x-1'
            : 'flex flex-col items-center px-1'
          }
        >
          <span className={compact ? 'text-muted-foreground' : 'text-[11px] text-muted-foreground'}>
            {compact ? <><span aria-hidden="true">{short}</span><span className="sr-only">{label}</span></> : label}
          </span>
          <span className="font-semibold tabular-nums text-foreground">
            {amount ?? <span aria-label="Unavailable">—</span>}
          </span>
          {amount && asOf && !compact && (
            <span className="text-[10px] text-muted-foreground">As of {asOf}</span>
          )}
        </span>
      ))}
    </span>
  )
}

/** The binder groups copies by number, so a saved foil flag cannot identify a reverse. */
export function CollectionPrices({ id, prices }: { id: string; prices: SetPrices | null }) {
  const entry = prices?.[id]
  const reverse = entry?.reverseAvg30Eur !== undefined || entry?.reverseMarketUsd !== undefined
  const standard = entry?.avg30Eur !== undefined || entry?.marketUsd !== undefined
  return (
    <div aria-live="polite">
      {(!reverse || standard) && (
        <>
          {reverse && <p className="mt-3 text-xs font-semibold">Standard print</p>}
          <CardPrices card={{ id, foil: false }} prices={prices} />
        </>
      )}
      {reverse && (
        <>
          <p className="mt-3 border-t border-border pt-3 text-xs font-semibold">
            {entry.reverseLabel ?? 'Reverse holo'}
          </p>
          <CardPrices card={{ id, foil: true, reverseHolo: true }} prices={prices} />
        </>
      )}
    </div>
  )
}
