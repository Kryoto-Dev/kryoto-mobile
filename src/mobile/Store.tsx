import { useEffect, useState } from 'react'
import { ExternalLink, Search, X } from '@/ui/pixel-icons'
import { Button, Caption, inputCls } from '@/ui'
import { API, openExternal } from '@/mobile/auth'
import { cn } from '@/lib/utils'
import { search, type Suggestion } from '@/mobile/catalog'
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
      <header className="sticky top-[var(--sat)] z-30 border-b border-border bg-background px-4 pb-3 pt-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t('mobile.store.searchPlaceholder')}
            enterKeyHint="search"
            autoCapitalize="off"
            autoCorrect="off"
            className={cn(inputCls, 'h-10 pl-9 pr-9')}
          />
          {q ? (
            <button type="button" aria-label={t('mobile.store.clearSearch')} onClick={() => setQ('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground">
              <X className="size-4" />
            </button>
          ) : null}
        </div>
      </header>
      <div className="grow px-4 pb-6 pt-3">{typed.length >= 2 ? <SearchResults q={typed} /> : <Browse />}</div>
    </div>
  )
}

/** The games for what was typed, 250 ms after the last keystroke, the most played first. */
function SearchResults({ q }: { q: string }) {
  const t = useT()
  const { push, fail } = useApp()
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
  // Not on Kryoto yet: ask for it, the title carried over (kryo.to's Request a game, in the browser).
  if (!results.length)
    return (
      <Notice title={t('mobile.store.noGamesTitle')} body={t('mobile.store.noGamesBody', { query: q })}>
        <Button onClick={() => void openExternal(`${API}/requests?q=${encodeURIComponent(q.slice(0, 200))}`)}>
          {t('mobile.store.requestGame')}
          <ExternalLink className="size-3" aria-label={t('mobile.store.opensSite')} />
        </Button>
      </Notice>
    )
  return (
    <ul className="grid gap-2">
      {results.map((r) => (
        <li key={r.slug}>
          <button type="button" onClick={() => push({ kind: 'game', slug: r.slug })} className="kryo-radius flex w-full items-center gap-3 border border-border bg-card p-2 text-left">
            <Poster src={r.cover} title={r.title} nsfw={r.nsfw} className="w-12 shrink-0" />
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
