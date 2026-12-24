import { useEffect, useMemo, useState } from 'react'
import { Plus, Search, Signpost, Star, X } from '@/ui/pixel-icons'
import { Button, Caption, inputCls } from '@/ui'
import { cn } from '@/lib/utils'
import { useDesign } from '@/lib/design'
import { search, type Suggestion } from '@/mobile/catalog'
import { compareBy, loadCatalog, useCatalog } from '@/mobile/catalog-store'
import { Browse } from '@/mobile/Browse'
import { useHideAdult, withoutAdult } from '@/mobile/adult'
import { useApp } from '@/mobile/context'
import { Busy, Notice, Poster, TopInset } from '@/mobile/parts'
import { useT } from '@/i18n'

/** Browse: the catalog, or a search of it. */
export function Store() {
  const t = useT()
  const [q, setQ] = useState('')
  const typed = q.trim()
  return (
    <div className="flex min-h-full flex-col">
      <TopInset />
      {/* Opaque, not glass: a blurred header over the scrolling grid redrew the
          blur every frame of a swipe (janky frames 5% -> 8% in the 0.17 pass). */}
      <header className="m-store-head sticky top-[var(--sat)] z-30 border-b border-border bg-background px-4 pb-3 pt-3">
        <div className="m-search relative">
          <Search className="pointer-events-none absolute start-3.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t('mobile.store.searchGames')}
            enterKeyHint="search"
            autoCapitalize="off"
            autoCorrect="off"
            className={cn(inputCls, 'h-10 ps-9 pe-9')}
          />
          {q ? (
            <button type="button" aria-label={t('library.sidebar.clear')} onClick={() => setQ('')} className="m-search__clear absolute end-3 top-1/2 -translate-y-1/2 text-muted-foreground">
              <X className="size-4" />
            </button>
          ) : null}
        </div>
      </header>
      <div className="grow px-4 pb-6 pt-3">{typed.length >= 2 ? <SearchResults q={typed} onClear={() => setQ('')} /> : <Browse />}</div>
    </div>
  )
}

/** The games for what was typed, 250 ms after the last keystroke, the most played first. */
function SearchResults({ q, onClear }: { q: string; onClear: () => void }) {
  const t = useT()
  const { push, fail } = useApp()
  const design = useDesign()
  const [found, setResults] = useState<Suggestion[] | null>(null)
  const hideAdult = useHideAdult()
  const results = found && withoutAdult(found, hideAdult)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let current = true
    setResults(null)
    setError(null)
    const t = window.setTimeout(() => {
      search(q)
        .then((r) => current && setResults(r))
        .catch((e: unknown) => current && setError(fail(e)))
    }, 250)
    return () => {
      current = false
      window.clearTimeout(t)
    }
  }, [q, fail, attempt])
  if (error) return <Notice title={t('mobile.store.searchFailed')} body={error} retry={() => setAttempt((n) => n + 1)} />
  if (!results) return <Busy />
  // Not on Kryoto yet: ask for it, the title carried over into Request a game.
  if (!results.length && design === 'shelf')
    return (
      <div className="grid gap-6">
        <Notice icon={<Search />} title={t('mobile.store.nothingMatchedQ', { q })} body={t('mobile.store.askForItAndIt')}>
          <Button variant="primary" onClick={() => push({ kind: 'requests', q: q.slice(0, 200) })}>
            <Signpost className="size-4" aria-hidden />
            {t('mobile.store.askForIt')}
          </Button>
          <Button variant="outline" onClick={onClear}>
            {t('shell.search.clear')}
          </Button>
        </Notice>
        <TopRated />
      </div>
    )
  if (!results.length)
    return (
      <Notice title={t('mobile.store.noGamesFound')} body={t('mobile.store.nothingOnKryoToMatches', { q })}>
        <Button variant="primary" onClick={() => push({ kind: 'requests', q: q.slice(0, 200) })}>
          <Plus className="size-3" />
          {t('game.menu.requestGame')}
        </Button>
      </Notice>
    )
  return (
    <ul className="grid gap-2">
      {results.map((r) => (
        <li key={r.slug}>
          <button type="button" onClick={() => push({ kind: 'game', slug: r.slug })} className="m-result kryo-radius flex w-full items-center gap-3 border border-border bg-card p-2 text-start">
            <Poster src={r.cover} title={r.title} nsfw={r.nsfw} className="w-12 shrink-0" small />
            <span className="grid min-w-0">
              <span className="truncate text-xs font-bold text-foreground">{r.title}</span>
              {r.year ? <Caption>{r.year}</Caption> : null}
            </span>
          </button>
        </li>
      ))}
    </ul>
  )
}

/**
 * The new design, under a search that found nothing: "Top rated right now",
 * the best rated games of the catalog this phone already holds, one tap each
 * (reference Shelf-Phone-empty; kryo.to's components/shelf/top-rated-
 * suggestions.tsx). Real games only; adult ones follow the reader's setting,
 * left out when hidden and blurred otherwise, like every cover.
 */
function TopRated({ count = 4 }: { count?: number }) {
  const t = useT()
  const { push } = useApp()
  const catalog = useCatalog()
  const hideAdult = useHideAdult()
  // Already loaded by Browse almost always; fresh, it asks nothing.
  useEffect(() => void loadCatalog(), [])
  const picks = useMemo(
    () =>
      withoutAdult(catalog.cards, hideAdult)
        .filter((g) => g.rating > 0)
        .sort(compareBy('rating'))
        .slice(0, count),
    [catalog.cards, hideAdult, count],
  )
  if (!picks.length) return null
  return (
    <section aria-labelledby="m-sugs-title" className="grid gap-2">
      <h2 id="m-sugs-title" className="k-eyebrow px-2">
        {t('mobile.store.topRatedRightNow')}
      </h2>
      <ul className="m-sugs">
        {picks.map((g) => (
          <li key={g.slug}>
            <button type="button" onClick={() => push({ kind: 'game', slug: g.slug })} className="m-sug w-full">
              <Poster src={g.cover} title={g.title} nsfw={!!g.nsfw} ratio="aspect-video" className="w-24 shrink-0" />
              <span className="grid min-w-0 gap-0.5">
                <span className="truncate text-[0.9375rem] font-semibold leading-5">{g.title}</span>
                <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Star className="size-3.5" aria-hidden />
                  <span className="tabular-nums">{g.rating}%</span>
                  {g.download_size ? (
                    <>
                      <span aria-hidden>·</span>
                      <bdi className="tabular-nums">{g.download_size}</bdi>
                    </>
                  ) : null}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
