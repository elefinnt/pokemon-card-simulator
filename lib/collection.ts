'use client'

import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import { useSession } from 'next-auth/react'
import type { OpenedPack } from './pokemon'
import { mergePackIntoCollection } from './collection-merge'
import {
  type CollectionData,
  emptyCollection,
} from './collection-types'
import {
  clearLocalCollection,
  hasLocalCollection,
  readLocalCollection,
  recordLocalPack,
  resetLocalCollection,
  subscribeLocalCollection,
} from './collection-local'

export type {
  BinderCard,
  CollectedCard,
  CollectionData,
  SetProgress,
  SetSummary,
} from './collection-types'

export {
  binderCardsForSet,
  cardsForSet,
  searchCards,
  summarizeSet,
} from './collection-types'

const SERVER_SNAPSHOT: CollectionData = Object.freeze(emptyCollection())

// ---- Remote collection state -----------------------------------------------

let remoteCache: CollectionData | null = null
let remoteRevision = 0
const remoteListeners = new Set<() => void>()

function notifyRemote() {
  remoteListeners.forEach((l) => l())
}

function subscribeRemote(listener: () => void): () => void {
  remoteListeners.add(listener)
  return () => remoteListeners.delete(listener)
}

function readRemote(): CollectionData {
  return remoteCache ?? SERVER_SNAPSHOT
}

async function fetchRemoteCollection(): Promise<CollectionData | null> {
  const res = await fetch('/api/collection')
  if (!res.ok) return null
  return (await res.json()) as CollectionData
}

async function importLocalIfNeeded(): Promise<CollectionData | null> {
  if (!hasLocalCollection()) return null

  const local = readLocalCollection()
  const res = await fetch('/api/collection', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(local),
  })

  if (!res.ok) return null

  clearLocalCollection()
  return (await res.json()) as CollectionData
}

// ---- Hook ------------------------------------------------------------------

export function useCollection() {
  const { data: session, status } = useSession()
  const isAuthenticated = status === 'authenticated' && !!session?.user

  const localData = useSyncExternalStore(
    subscribeLocalCollection,
    readLocalCollection,
    () => SERVER_SNAPSHOT,
  )

  const remoteData = useSyncExternalStore(
    subscribeRemote,
    readRemote,
    () => SERVER_SNAPSHOT,
  )

  const [loading, setLoading] = useState(false)
  const [syncError, setSyncError] = useState<string | null>(null)

  const refreshRemote = useCallback(async () => {
    const revision = remoteRevision
    const data = await fetchRemoteCollection()
    if (data && revision === remoteRevision) {
      remoteCache = data
      notifyRemote()
    }
    return data
  }, [])

  useEffect(() => {
    if (!isAuthenticated) {
      remoteRevision++
      remoteCache = null
      notifyRemote()
      return
    }

    let cancelled = false
    setLoading(true)
    setSyncError(null)

    ;(async () => {
      try {
        const imported = await importLocalIfNeeded()
        if (cancelled) return

        if (imported) {
          remoteCache = imported
          notifyRemote()
        } else {
          await refreshRemote()
        }
      } catch {
        if (!cancelled) {
          setSyncError('Could not load your collection.')
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()

    return () => {
      cancelled = true
    }
  }, [isAuthenticated, refreshRemote])

  const record = useCallback(
    async (opened: OpenedPack) => {
      if (isAuthenticated) {
        if (!remoteCache) {
          // The successful opening is already included by the server.
          await refreshRemote()
          return
        }
        remoteCache = mergePackIntoCollection(remoteCache, opened)
        remoteRevision++
        notifyRemote()
        return
      }
      recordLocalPack(opened)
    },
    [isAuthenticated, refreshRemote],
  )

  const reset = useCallback(async () => {
    if (isAuthenticated) {
      const res = await fetch('/api/collection', { method: 'DELETE' })
      if (res.ok) {
        remoteRevision++
        remoteCache = emptyCollection()
        notifyRemote()
      }
      return
    }
    resetLocalCollection()
  }, [isAuthenticated])

  const data = isAuthenticated ? remoteData : localData

  return {
    data,
    record,
    reset,
    refresh: refreshRemote,
    loading: isAuthenticated && loading,
    syncError,
    isAuthenticated,
    // The empty server snapshot is also used before or after a failed load.
    hasRemoteCollection: isAuthenticated && remoteData !== SERVER_SNAPSHOT,
  }
}

/** @deprecated Use reset() from useCollection() instead. */
export function resetCollection() {
  resetLocalCollection()
}

/** @deprecated Guest-only; signed-in opens are recorded server-side. */
export function recordPack(opened: OpenedPack) {
  recordLocalPack(opened)
}
