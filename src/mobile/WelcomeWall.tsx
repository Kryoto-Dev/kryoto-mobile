import { useEffect, useMemo } from 'react'
import { withoutAdult } from '@/mobile/adult'
import { siteUrl } from '@/mobile/auth'
import { loadCatalog, useCatalog } from '@/mobile/catalog-store'

/** Three across and seven down: enough to run out under the logo on the tallest phone. */
const COVERS = 21

/**
 * The newest games on kryo.to above Welcome's logo, coming apart into cells
 * before they reach it. Real covers from the catalog Browse is about to need
 * anyway; never adult ones, since nobody has said yet what they want to see.
 * Without a connection there is no wall, and Welcome is the logo and its buttons.
 */
export function WelcomeWall() {
  const { cards } = useCatalog()
  useEffect(() => {
    void loadCatalog()
  }, [])
  const covers = useMemo(
    () =>
      withoutAdult(cards, true)
        .map((c) => ({ slug: c.slug, src: siteUrl(c.cover) }))
        .filter((c) => c.src)
        .slice(0, COVERS),
    [cards],
  )
  if (covers.length < COVERS) return null
  return (
    <div aria-hidden className="m-welcome-wall pointer-events-none absolute inset-x-0 top-0 overflow-hidden">
      <div className="grid grid-cols-3 gap-1.5 p-1.5">
        {covers.map((c) => (
          <span key={c.slug} className="kryo-radius block aspect-video overflow-hidden bg-card">
            <img src={c.src!} alt="" decoding="async" data-blur="none" className="size-full object-cover" onError={(e) => (e.currentTarget.style.visibility = 'hidden')} />
          </span>
        ))}
      </div>
    </div>
  )
}
