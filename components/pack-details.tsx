import { summarizeSet, type CollectionData } from '@/lib/collection-types'
import type { PackDef } from '@/lib/packs'
import { binderGroupsForPack } from '@/lib/set-companions'

export function PackDetails({ pack, collection }: { pack: PackDef; collection?: CollectionData }) {
  const groups = binderGroupsForPack(pack.id)
  const summary = collection && summarizeSet(collection, pack.id, pack.total)
  const prefix = [`${pack.name} — `, `${pack.name}. `].find(text => pack.blurb.startsWith(text))
  const blurb = pack.blurb.slice(prefix?.length ?? 0)
  const counts = `${pack.packSize} cards per pack · ${pack.total} in the set`

  return (
    <div className="mt-4 w-full text-center text-muted-foreground">
      <p className="text-balance text-sm">{blurb.charAt(0).toUpperCase() + blurb.slice(1)}</p>
      {groups ? (
        <details className="mt-1.5 text-xs">
          <summary className="cursor-pointer font-semibold hover:text-foreground">{counts}</summary>
          <p className="mt-1">{groups.map(group => `${group.label} (${group.total} cards)`).join(' · ')}</p>
        </details>
      ) : (
        <p className="mt-1.5 text-xs font-semibold">{counts}</p>
      )}
      {summary && summary.poolTotal > 0 && (
        <div className="mx-auto mt-4 max-w-xs">
          <div className="flex justify-between text-xs font-medium tabular-nums">
            <span><strong className="text-foreground">{summary.uniqueOwned}</strong> / {summary.poolTotal} collected</span>
            <span className="font-semibold text-foreground">{Math.round(Math.min(1, summary.completion) * 1000) / 10}%</span>
          </div>
          <div
            role="progressbar"
            aria-label={`${pack.name} collection`}
            aria-valuenow={Math.min(summary.uniqueOwned, summary.poolTotal)}
            aria-valuemax={summary.poolTotal}
            aria-valuetext={`${summary.uniqueOwned} of ${summary.poolTotal} cards collected`}
            className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted"
          >
            <div className="h-full rounded-full bg-primary" style={{ width: `${summary.completion * 100}%` }} />
          </div>
        </div>
      )}
    </div>
  )
}
