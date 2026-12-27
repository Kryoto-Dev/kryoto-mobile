import { useEffect, useMemo, useState } from 'react'
import { useHideAdult, withoutAdult } from '@/mobile/adult'
import { CatalogGameCard, UploadCard } from '@/mobile/cards'
import { compareBy, loadCatalog, useCatalog, type Sort } from '@/mobile/catalog-store'
import { Plus } from '@/ui/pixel-icons'
import { Button } from '@/ui'
import { useApp } from '@/mobile/context'
import { Busy, Chip, Notice, Sentinel, Strip } from '@/mobile/parts'
import { GenreIcon } from '@/mobile/genre-icons'
import { wordsOf } from '@/mobile/said'
import { useUploadSlots } from '@/mobile/upload'
import { useT } from '@/i18n'
import { useDesign } from '@/lib/design'

/** How many games Browse draws at first, and each time the end comes into view. */
const PAGE = 24

/** `label` is a message key. */
const SORTS: { id: Sort; label: string }[] = [
  { id: 'new', label: 'mobile.browse.sortNewest' },
  { id: 'rating', label: 'mobile.browse.sortRating' },
  { id: 'released', label: 'mobile.browse.sortReleased' },
  { id: 'az', label: 'mobile.browse.sortAz' },
]

/** The first games' places while the catalog is on its way: the same cards with nothing in them, so none of them moves when it comes. */
function Waiting() {
  return (
    <ul aria-hidden className="grid grid-cols-2 gap-3">
      {[72, 54, 86, 60, 78, 48].map((width, i) => (
        <li key={i} className="m-gamecard kryo-radius overflow-hidden border border-border bg-card">
          <div className="m-trace-cells aspect-video" />
          <div className="grid gap-2 p-2.5">
            <span className="m-trace h-3.5" style={{ width: `${width}%` }} />
            <span className="m-trace h-3 w-full" />
            <span className="m-trace h-3 w-2/3" />
            <span className="m-trace mt-6 h-3 w-1/2" />
          </div>
        </li>
      ))}
    </ul>
  )
}

/**
 * Browse games, as kryo.to draws it: the whole catalog (filtered and sorted
 * here), with the games still arriving first, their names filling in as they
 * upload.
 */
export function Browse() {
  const t = useT()
  const design = useDesign()
  const { push } = useApp()
  const catalog = useCatalog()
  // The account's Hide leaves adult games out, as kryo.to's Browse does.
  const hideAdult = useHideAdult()
  const cards = useMemo(() => withoutAdult(catalog.cards, hideAdult), [catalog.cards, hideAdult])
  const uploads = useUploadSlots()
  const [genre, setGenre] = useState<string | null>(null)
  const [sort, setSort] = useState<Sort>('new')
  const [shown, setShown] = useState(PAGE)

  useEffect(() => {
    void loadCatalog()
  }, [])
  // A new filter starts at the top of a short list again.
  useEffect(() => setShown(PAGE), [genre, sort])

  // The genres most games carry, most first.
  const genres = useMemo(() => {
    const count = new Map<string, number>()
    for (const g of cards) for (const name of g.genres) count.set(name, (count.get(name) ?? 0) + 1)
    return [...count]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([name]) => name)
  }, [cards])

  const list = useMemo(() => {
    const matching = genre ? cards.filter((g) => g.genres.includes(genre)) : cards
    return [...matching].sort(compareBy(sort))
  }, [cards, genre, sort])

  // Games still arriving lead the list, as on the site, unless a genre is picked.
  const arriving = genre ? [] : uploads
  const count = genre || hideAdult ? list.length : Math.max(catalog.total, list.length)

  return (
    <div className="grid gap-3">
      <div className="flex items-center justify-between gap-3">
        <div className="grid min-w-0 gap-0.5">
          <h1 className="text-lg font-bold tracking-tight text-foreground">{t('mobile.browse.browseGames')}</h1>
          <p className="text-[11px] text-muted-foreground">
            {/* No count until something has loaded: "0 games" reads as an empty catalog. */}
            {catalog.cards.length ? (
              <>
                <span className="tabular-nums text-foreground">{count.toLocaleString()}</span> {t('mobile.browse.gamesWord', { count })}
                {catalog.loading ? <span className="text-muted-foreground/70"> {t('mobile.browse.loadingMore')}</span> : null}
              </>
            ) : catalog.error ? '' : t('mobile.browse.loadingGames')}
          </p>
        </div>
        {/* A game that is not here: ask for it, and see what you asked for (Preview report 16). */}
        <Button size="sm" onClick={() => push({ kind: 'requests' })}>
          <Plus className="size-3" />
          {t('game.menu.requestGame')}
        </Button>
      </div>
      <Strip>
        <Chip active={genre === null} onClick={() => setGenre(null)}>
          {t('kdn.parts.all')}
        </Chip>
        {genres.map((g) => (
          <Chip key={g} active={genre === g} onClick={() => setGenre(g)} icon={<GenreIcon genre={g} className="size-3.5 shrink-0" />}>
            {g}
          </Chip>
        ))}
      </Strip>
      <Strip>
        {SORTS.map((s) => (
          <Chip key={s.id} active={sort === s.id} onClick={() => setSort(s.id)}>
            {t(s.label)}
          </Chip>
        ))}
      </Strip>
      <ul className="grid grid-cols-2 gap-3">
        {arriving.map((u) => (
          <li key={u.id}>
            <UploadCard upload={u} onOpen={u.slug ? () => push({ kind: 'game', slug: u.slug! }) : undefined} />
          </li>
        ))}
        {list.slice(0, shown).map((g) => (
          <li key={g.slug}>
            <CatalogGameCard game={g} onOpen={() => push({ kind: 'game', slug: g.slug })} />
          </li>
        ))}
      </ul>
      {catalog.error ? (
        <Notice title={t('mobile.browse.couldNotLoadGames')} body={wordsOf(t, catalog.error)} retry={() => void loadCatalog(true)} />
      ) : !catalog.cards.length ? (
        design === 'shelf' ? <Waiting /> : <Busy />
      ) : !list.length ? (
        <Notice title={t('mobile.browse.noGames')} body={t('mobile.browse.nothingMatchesThisFilter')} />
      ) : null}
      <Sentinel disabled={shown >= list.length} at={shown} onSeen={() => setShown((n) => n + PAGE)} />
    </div>
  )
}
