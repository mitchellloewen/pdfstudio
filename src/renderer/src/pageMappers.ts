/**
 * Screen-to-page mapping for every page currently laid out in the viewer,
 * keyed by leaf id. A picture dropped from one page onto another needs the
 * *target* page's mapping, which only that page's PageView knows.
 */
import type { Pt } from './pdf/types'

type Mapper = (clientX: number, clientY: number) => Pt | null

const mappers = new Map<string, Mapper>()

/** Register a page's mapping; call the returned function to remove it. */
export function registerPageMapper(leafId: string, fn: Mapper): () => void {
  mappers.set(leafId, fn)
  return () => {
    if (mappers.get(leafId) === fn) mappers.delete(leafId)
  }
}

export function pageMapper(leafId: string): Mapper | undefined {
  return mappers.get(leafId)
}
