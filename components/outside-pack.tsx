'use client'

import { usePathname } from 'next/navigation'
import { packSlugFromPath } from '@/lib/nav'

/** The simulator changes the URL with pushState without remounting its page. */
export function OutsidePack({ children }: { children: React.ReactNode }) {
  return packSlugFromPath(usePathname()) ? null : children
}
