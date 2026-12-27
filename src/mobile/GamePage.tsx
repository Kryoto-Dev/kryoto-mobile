import { useEffect, useMemo, useState } from 'react'
import { Bookmark, ChevronRight, CircleHelp, Download, ExternalLink, FileText, Library as LibraryIcon } from '@/ui/pixel-icons'
import { Button, Caption, Label, Stat, Tag } from '@/ui'
import { cn } from '@/lib/utils'
import { useDesign } from '@/lib/design'
import { STATUS_LABEL, STATUSES, type SavedStatus } from '@/hooks/useSaved'
import { API, openExternal } from '@/mobile/auth'
import { CatalogGameCard } from '@/mobile/cards'
import { AddToCollection } from '@/mobile/Collections'
import { comingSoon as loadComingSoon, game as loadGame, releases as loadReleases, savedLibrary, setSaved, type ComingSoon, type Credit, type GameDetail, type GameFull, type Release } from '@/mobile/catalog'
import type { CatalogCard } from '@/mobile/catalog-store'
import { useShowAdult } from '@/mobile/adult'
import { ComingSoonPage } from '@/mobile/coming-soon'
import { useApp } from '@/mobile/context'
import { useAgo } from '@/mobile/format'
import { Comments, Description, Information, LaunchOptions, Requirements, Reviews, TestedBlock, Writeups } from '@/mobile/game-sections'
import { ProfileLink, TeamName } from '@/mobile/identity'
import { Block, Busy, Note, Notice, PageHeader, PlayButton, Poster, Sheet, SheetRow } from '@/mobile/parts'
import { openCount } from '@/mobile/Downloads'
import { GenreIcon } from '@/mobile/genre-icons'
import { VerifiedShield } from '@/mobile/pixel-badges'
import { CommunityBuildNote, isCommunityRelease } from '@/mobile/community-build'
import { ScreenshotStrip } from '@/mobile/screenshots'
import { ApiError } from '@/mobile/net'
import { Players } from '@/mobile/players'
import { useT } from '@/i18n'

/** A related game as a Browse card. */
function toCard(g: GameFull): CatalogCard {
  return {
    slug: g.slug,
    title: g.title,
    cover: g.cover ?? '',
    short: g.short ?? '',
    developer: g.developer ?? '',
    genres: g.genres ?? [],
    tags: [],
    rating: g.rating ?? 0,
    year: Number(g.year) || 0,
    download_size: g.download_size,
    created_at_ms: g.created_at ? Date.parse(g.created_at) : undefined,
    built_at_ms: g.last_build_at ? Date.parse(g.last_build_at) : undefined,
    verified: g.verification === 'verified',
    nsfw: g.nsfw,
  }
}

/** "Added by" and its name, to the profile when there is one. */
function CreditLine({ label, who }: { label: string; who: Credit }) {
  return (
    <span>
      {label}{' '}
      <ProfileLink username={who.username} className="font-bold text-foreground">
        <TeamName username={who.username}>{who.name}</TeamName>
      </ProfileLink>
    </span>
  )
}

/**
 * "Problem with this game?": the two ways kryo.to helps, behind one button on
 * the game's page and on a PC game's page: the help flow on kryo.to
 * (`?help=1`, which opens a ticket), and an update request, here (Requests.tsx).
 */
export function ProblemSheet({ open, onClose, slug }: { open: boolean; onClose: () => void; slug: string }) {
  const t = useT()
  const { push } = useApp()
  const visit = (path: string) => {
    onClose()
    void openExternal(`${API}${path}`)
  }
  return (
    <Sheet open={open} onClose={onClose} title={t('game.page.problem')}>
      <SheetRow onClick={() => visit(`/game/${encodeURIComponent(slug)}?help=1`)}>
        {t('mobile.game.itDoesNotWorkGet')}
        <ExternalLink className="size-3.5" aria-label={t('mobile.game.opensKryoTo')} />
      </SheetRow>
      <SheetRow
        onClick={() => {
          onClose()
          // Once the sheet's own history entry is gone (parts.tsx useBackCloses): that pop would close the page this opens.
          window.addEventListener('popstate', () => window.setTimeout(() => push({ kind: 'requests', update: slug }), 0), { once: true })
        }}
      >
        {t('mobile.game.theBuildIsOutOf')}
        <ChevronRight className="size-3.5 rtl:-scale-x-100" aria-hidden />
      </SheetRow>
    </Sheet>
  )
}

/** A catalog game as kryo.to's page shows it: the download box, then everything about the game, then more like it. */
export function GamePage({ slug }: { slug: string }) {
  const t = useT()
  const ago = useAgo()
  const { back, push, link, links, signedIn, signIn, token, toast, fail, connectThenSend } = useApp()
  const blurAdult = !useShowAdult()
  const shelf = useDesign() === 'shelf'
  const [detail, setDetail] = useState<GameDetail | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [status, setStatus] = useState<SavedStatus | null>(null)
  const [saveSheet, setSaveSheet] = useState(false)
  const [listSheet, setListSheet] = useState(false)
  const [infoSheet, setInfoSheet] = useState(false)
  const [rels, setRels] = useState<Release[] | null>(null)
  const [sending, setSending] = useState(false)
  const [problemSheet, setProblemSheet] = useState(false)
  // Not published but on its way: kryo.to's coming-soon page at the same address.
  const [arriving, setArriving] = useState<ComingSoon | null>(null)

  const load = () => {
    setError(null)
    setDetail(null)
    setArriving(null)
    loadGame(slug)
      .then(setDetail)
      .catch(async (e: unknown) => {
        const soon = e instanceof ApiError && e.status === 404 ? await loadComingSoon(slug).catch(() => null) : null
        if (soon) setArriving(soon)
        else setError(fail(e))
      })
  }
  useEffect(load, [slug]) // eslint-disable-line react-hooks/exhaustive-deps

  // Which of your lists it is on now, if any.
  useEffect(() => {
    if (!token) return
    let current = true
    savedLibrary(token)
      .then((lib) => current && setStatus(lib.entries.find((e) => e.slug === slug)?.status ?? null))
      .catch((e: unknown) => current && void fail(e))
    return () => {
      current = false
    }
  }, [token, slug, fail])

  // The releases come when somebody asks for them.
  useEffect(() => {
    if (!infoSheet || rels) return
    loadReleases(slug)
      .then(setRels)
      .catch(() => setRels([]))
  }, [infoSheet, rels, slug])

  const g = detail?.game
  const related = useMemo(() => (detail?.related ?? []).filter((r) => r.slug !== slug).slice(0, 6).map(toCard), [detail, slug])

  const save = async (next: SavedStatus) => {
    if (!token || !g) return
    const target = status === next ? null : next
    setSaveSheet(false)
    try {
      await setSaved(token, g, target)
      setStatus(target)
    } catch (e) {
      toast(fail(e))
    }
  }

  const send = async () => {
    if (!g || sending) return
    // No PC yet: Connect, then back here with the download sent (App.tsx).
    if (link.state === 'unlinked') return connectThenSend(g.slug)
    setSending(true)
    await link.download(g.slug)
    setSending(false)
  }

  const pcName = links.lan?.name || links.relay?.name
  // What the linked PC already has: the game installed (Play), or its download on the way.
  const onPc = link.snapshot?.games.find((x) => x.slug === slug) ?? null
  const running = !!onPc && !!link.snapshot?.running.includes(onPc.id)
  const arrivals = (link.snapshot?.downloads ?? []).filter((d) => d.slug === slug && openCount([d]) > 0)
  const coming = arrivals.length > 0
  // One that stopped says so: "Downloading" over a failed or paused one reads as if it still runs.
  const stopped = coming && arrivals.every((d) => d.status === 'failed' || d.status === 'paused') ? (arrivals.some((d) => d.status === 'paused') ? 'mobile.game.pausedOn' : 'mobile.game.failedOn') : null
  const openDownloads = () => window.dispatchEvent(new CustomEvent('mobile-notification-open', { detail: 'downloads' }))
  const { addedBy, reviewedBy } = detail?.credits ?? {}
  const controller = g?.features?.find((f) => /controller/i.test(f))

  if (arriving) return <ComingSoonPage slug={slug} data={arriving} onLive={load} />

  return (
    // The new design: the art full-bleed under the glass header, the title on
    // its faded foot and the download card floating over it (styles/shelf.css,
    // reference Shelf-Game); the game's own logo is the title there, so it is
    // left off. Classic keeps the banner, its logo and the card below.
    <div className={cn('flex min-h-full flex-col', g && detail && !error && 'm-game')}>
      <PageHeader title={g?.title ?? t('mobile.library.game')} onBack={back} />
      {error ? (
        <Notice title={t('mobile.game.couldNotLoadThisGame')} body={error} retry={load} />
      ) : !g || !detail ? (
        <Busy />
      ) : (
        <div className="grid gap-4 pb-6">
          <div className="m-hero relative">
            <Poster src={(shelf ? detail.hero : null) ?? g.cover_horizontal ?? g.cover ?? detail.hero} title={g.title} nsfw={!!g.nsfw} ratio="aspect-[460/215]" className="!rounded-none border-x-0" retry />
            {detail.logo && !shelf && !(g.nsfw && blurAdult) ? <img src={detail.logo} alt="" className="pointer-events-none absolute inset-x-0 bottom-4 mx-auto max-h-16 max-w-[60%] object-contain" /> : null}
          </div>

          <div className="grid gap-4 px-4">
            <div className="m-game__head grid gap-2">
              {g.genres.length ? (
                <div className="flex flex-wrap gap-1.5">
                  {g.genres.map((x) => (
                    <Tag key={x}>
                      <GenreIcon genre={x} />
                      {x}
                    </Tag>
                  ))}
                </div>
              ) : null}
              <h2 className="m-game__title text-2xl font-bold leading-tight tracking-tight text-foreground">{g.title}</h2>
              <Caption>{[g.developer, g.year].filter(Boolean).join(' - ') || t('mobile.game.unknownDeveloper')}</Caption>
              {g.verification === 'verified' || controller ? (
                <div className="flex flex-wrap gap-1.5">
                  {g.verification === 'verified' ? (
                    <Tag className="border-success/50 text-success">
                      <VerifiedShield label={t('mobile.badge.postedOnItsWay')} className="text-[12px]" />
                      {t('mobile.game.verified')}
                    </Tag>
                  ) : null}
                  {controller ? <Tag>{/full/i.test(controller) ? t('mobile.game.fullController') : t('game.menu.controller')}</Tag> : null}
                </div>
              ) : null}
              {addedBy || reviewedBy ? (
                <div className="grid gap-0.5 text-[11px] text-muted-foreground">
                  {addedBy ? <CreditLine label={t('mobile.game.addedBy')} who={addedBy} /> : null}
                  {reviewedBy ? <CreditLine label={t('mobile.game.reviewedAndTestedBy')} who={reviewedBy} /> : null}
                </div>
              ) : null}
            </div>

            {/* The download box. */}
            <Block className="k-action gap-4 border-primary/60">
              <div className="grid gap-2">
                {onPc ? (
                  <>
                    <PlayButton size="lg" running={running} starting={link.starting.has(onPc.id)} offline={link.state === 'offline'} onPlay={() => void link.play(onPc.id)} onStop={() => void link.stop(onPc.id)} />
                    <Button size="sm" variant="ghost" onClick={() => push({ kind: 'lib', id: onPc.id })}>
                      <LibraryIcon className="size-3" />
                      {t('mobile.game.installedOn', { name: pcName || t('mobile.yourPc') })}
                    </Button>
                  </>
                ) : coming ? (
                  <Button variant="primary" size="lg" className="tracking-wider" onClick={openDownloads}>
                    <Download className={cn('size-4', !stopped && 'm-working')} />
                    {t(stopped ?? 'mobile.game.downloadingOn', { name: pcName || t('mobile.yourPc') })}
                  </Button>
                ) : (
                  <Button variant="primary" size="lg" className="tracking-wider" disabled={sending} onClick={() => void send()}>
                    <Download className="size-4" />
                    {sending ? t('friends.inviteFriend.sending') : `${t('mobile.game.download')}${g.download_size ? ` - ${g.download_size}` : ''}`}
                  </Button>
                )}
                <div className="grid grid-cols-2 gap-2">
                  <Button onClick={signedIn ? () => setSaveSheet(true) : signIn}>
                    <Bookmark className={cn('size-3', status && 'fill-current')} />
                    {status ? t(STATUS_LABEL[status]) : t('chat.file.save')}
                  </Button>
                  <Button onClick={() => setInfoSheet(true)}>
                    <FileText className="size-3" />
                    {t('mobile.game.releaseInfo')}
                  </Button>
                </div>
                {onPc || coming ? null : <Note>{pcName ? t('mobile.game.sendsToPcnameAsIf', { pcName }) : t('mobile.game.connectYourPcAndThe')}</Note>}
              </div>
              <dl className="grid grid-cols-[repeat(3,auto)] justify-between gap-x-3 gap-y-3.5">
                {g.version ? <Stat label={t('mobile.game.version')} value={g.version} /> : null}
                {g.size ? <Stat label={t('mobile.game.installSize')} value={g.size} /> : null}
                {g.created_at ? <Stat label={t('mobile.library.added')} value={ago(g.created_at)} /> : null}
              </dl>
              <Button size="sm" variant="ghost" className="justify-self-start" onClick={() => setProblemSheet(true)}>
                <CircleHelp className="size-3" />
                {t('game.page.problem')}
              </Button>
            </Block>

            <ScreenshotStrip shots={detail.screenshots} title={g.title} nsfw={!!g.nsfw} blur={!!g.nsfw && blurAdult} />

            <Description game={g} />
            <Reviews game={g} />
            <TestedBlock game={g} />
            <LaunchOptions game={g} />
            <Information game={g} />
            <Requirements game={g} />
            <Writeups slug={g.slug} version={g.version ?? null} />
            <Players slug={g.slug} />
            <Comments slug={g.slug} />

            {related.length ? (
              <section className="grid gap-3">
                <Label>{t('mobile.game.moreLikeThis')}</Label>
                <ul className="grid grid-cols-2 gap-3">
                  {related.map((r) => (
                    <li key={r.slug}>
                      <CatalogGameCard game={r} onOpen={() => push({ kind: 'game', slug: r.slug })} />
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
          </div>
        </div>
      )}

      <Sheet open={saveSheet} onClose={() => setSaveSheet(false)} title={t('mobile.game.saveTo')}>
        {STATUSES.map((s) => (
          <SheetRow key={s} active={status === s} onClick={() => void save(s)}>
            {t(STATUS_LABEL[s])}
          </SheetRow>
        ))}
        <SheetRow onClick={() => { setSaveSheet(false); setListSheet(true) }}>{t('mobile.game.addToACollection')}</SheetRow>
      </Sheet>
      <AddToCollection open={listSheet} onClose={() => setListSheet(false)} slug={slug} title={detail?.game.title ?? ''} />

      <ProblemSheet open={problemSheet} onClose={() => setProblemSheet(false)} slug={slug} />

      <Sheet open={infoSheet} onClose={() => setInfoSheet(false)} title={t('mobile.game.releaseInfo')}>
        {g && (g.source || g.steam_build_id || g.view_count != null || g.download_count != null) ? (
          <dl className="grid grid-cols-2 gap-x-3 gap-y-3 border-b border-border px-1 pb-3">
            {g.source ? <Stat label={t('shell.about.source')} value={g.source} /> : null}
            {g.steam_build_id ? <Stat label={t('mobile.game.steamBuild')} value={g.steam_build_id} /> : null}
            {g.view_count != null ? <Stat label={t('mobile.game.views')} value={g.view_count.toLocaleString()} /> : null}
            {g.download_count != null ? <Stat label={t('shell.footer.downloads')} value={g.download_count.toLocaleString()} /> : null}
          </dl>
        ) : null}
        {!rels ? (
          <Busy />
        ) : !rels.length ? (
          <Note className="px-1 py-3">{t('mobile.game.noReleaseDetailsAreAvailable')}</Note>
        ) : (
          <ul className="grid gap-2">
            {rels.map((r) => (
              <li key={r.id} className="grid gap-0.5 border-b border-border pb-2 last:border-b-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold text-foreground">{r.version}</span>
                  <span className="text-[10px] uppercase tracking-wider text-muted-foreground">{r.archived ? t('mobile.game.archived') : r.primary ? t('mobile.game.current') : t('mobile.game.older')}</span>
                </div>
                <Caption className="normal-case tracking-normal">{[r.label, r.source, r.download_size, ago(r.created_at)].filter(Boolean).join(' - ')}</Caption>
                {isCommunityRelease(r) ? <CommunityBuildNote /> : null}
              </li>
            ))}
          </ul>
        )}
      </Sheet>
    </div>
  )
}
