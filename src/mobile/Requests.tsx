import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { AlertTriangle, ArrowRight, Ban, Bell, Check, ChevronDown, ExternalLink, Library as LibraryIcon, RotateCcw, Rocket, Search, Truck, X, Zap } from '@/ui/pixel-icons'
import { Busy as Cells, Button, Caption, Tag, inputCls } from '@/ui'
import { cn } from '@/lib/utils'
import { API, openExternal, siteUrl } from '@/mobile/auth'
import { FieldRow, RichField, Status } from '@/mobile/account/forms'
import { useApp } from '@/mobile/context'
import { ProfileLink, TeamName } from '@/mobile/identity'
import { ApiError } from '@/mobile/net'
import { Block, Busy, Chip, Note, Notice, PageHeader, Poster, Sheet, Strip } from '@/mobile/parts'
import {
  BOARD_TABS,
  UPDATE_NOTE_MIN,
  declineAge,
  hasLink,
  isSteamRef,
  knownRequest,
  lookup as askLookup,
  myRequests,
  midSentence,
  openRequest,
  placeText,
  prioritize,
  promiseLabel,
  rejectBlurb,
  rejectReason,
  removePriority,
  stateWord,
  trials as loadTrials,
  waitToo,
  withdraw,
  board as loadBoard,
  type Board,
  type BoardSort,
  type BoardTab,
  type CloseGame,
  type Decline,
  type Known,
  type Listing,
  type Mine,
  type MyRequest,
  type PublicRequest,
  type RequestState,
  type RerequestPrompt,
  type SteamGame,
  type Trials,
  type UpdatePrefill,
} from '@/mobile/request-api'
import { RichText } from '@/rich/RichText'
import { T, useI18n, useT } from '@/i18n'
import { dateLocale } from '@/mobile/format'
import { formatNumber, type Translator } from '@/i18n/core'

/**
 * Request a game, Your requests with how close each is, and Requested games:
 * kryo.to's /requests in the app (its components/requests/request-form.tsx,
 * my-requests.tsx and request-board.tsx), with the site's own words. kryo.to
 * decides limits, duplicates and declines; this only shows what it answers.
 * The public list is games only: nobody who asked or waits is ever named.
 *
 * `q`: text from a search that found nothing, looked up as the form opens.
 * `update`: a listing's slug, from a game's page: the form opens as an update
 * request for it. `pick`: a request to point out (a coming-soon page's link).
 */
export function RequestsPage({ q, update, pick }: { q?: string; update?: string; pick?: string }) {
  const i18n = useI18n()
  const { t } = i18n
  const { back, signedIn, signIn, token, me, push, fail } = useApp()
  const [mine, setMine] = useState<Mine | null>(null)
  const [error, setError] = useState<string | null>(null)
  // A kryo.to from before the app had this screen (no `/api/requests/mine`): its own page does the same.
  const [older, setOlder] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [picked, setPicked] = useState<string | null>(pick ?? null)
  const [other, setOther] = useState<Known | null>(null)
  // The listing the form is asking an update for right now (it can switch into and out of that), for the page's own words.
  const [target, setTarget] = useState<Listing | null>(null)

  useEffect(() => {
    if (!token) return
    let current = true
    setError(null)
    myRequests(token, update)
      .then((m) => current && setMine(m))
      .catch((e: unknown) => {
        if (!current) return
        if (e instanceof ApiError && e.status === 404) setOlder(true)
        else setError(fail(e))
      })
    return () => {
      current = false
    }
  }, [token, update, fail, attempt])

  // After something changed: the list again, the form left as it is.
  const reload = useCallback(async () => {
    if (!token) return
    const next = await myRequests(token)
    setMine((was) => ({ ...next, update: was?.update ?? null }))
  }, [token])

  // A request pointed at that is not one of theirs: the game and where it stands, as the site says it.
  const theirs = !!pick && !!mine && mine.requests.some((r) => r.slug === pick)
  useEffect(() => {
    if (!token || !pick || !mine || theirs) return
    let current = true
    knownRequest(token, pick)
      .then((k) => current && setOther(k))
      .catch(() => {})
    return () => {
      current = false
    }
  }, [token, pick, mine, theirs])

  if (!signedIn || !token) {
    return (
      <>
        <PageHeader title={t('mobile.requests.title')} onBack={back} />
        <div className="grid gap-6 p-4">
          <Notice title={t('mobile.requests.title')} body={t('mobile.requests.introSignedOut')}>
            <Button variant="primary" onClick={signIn}>
              {t('mobile.requests.signInToRequest')}
            </Button>
          </Notice>
          <RequestedGames token={null} />
        </div>
      </>
    )
  }

  return (
    <div className="flex min-h-full flex-col">
      <PageHeader title={target ? t('mobile.requests.askForUpdate') : t('mobile.requests.title')} onBack={back} />
      <div className="grid gap-6 p-4">
        {error ? <Notice title={t('mobile.requests.couldNotLoadRequests')} body={error} retry={() => setAttempt((n) => n + 1)} /> : null}
        {older ? (
          <Notice title={t('mobile.requests.requestsOpenOnKryoTo')} body={t('mobile.requests.thisKryoToDoesNot')}>
            <Button
              variant="primary"
              onClick={() => void openExternal(`${API}/requests${update ? `?update=${encodeURIComponent(update)}` : q ? `?q=${encodeURIComponent(q.slice(0, 200))}` : ''}`)}
            >
              {t('mobile.requests.title')}
              <ExternalLink className="size-3" aria-label={t('mobile.game.opensKryoTo')} />
            </Button>
          </Notice>
        ) : null}
        {!mine && !error && !older ? <Busy /> : null}
        {mine ? (
          <>
            <Note>{target ? t('mobile.requests.updateIntro', { title: target.title }) : t('mobile.requests.intro')}</Note>
            {/* The rule kryo.to holds a request to, said before the form is filled in. */}
            {me && me.email && !me.emailVerifiedAt ? (
              <p role="status" className="kryo-radius border border-primary/60 bg-primary/5 px-4 py-3 text-xs leading-relaxed text-foreground">
                {t('mobile.requests.verifyEmail')}{' '}
                <button type="button" className="font-bold text-primary underline underline-offset-2" onClick={() => push({ kind: 'settings', section: 'account' })}>
                  {t('mobile.requests.verifyEmailLink')}
                </button>
              </p>
            ) : null}
            <RequestForm
              token={token}
              openLimit={mine.openLimit}
              initialTarget={mine.update?.target ?? null}
              onTarget={setTarget}
              initialPrefill={mine.update?.prefill ?? null}
              initialQuery={mine.update ? '' : (q ?? '').trim().slice(0, 200)}
              onSent={(slug) => {
                setPicked(slug)
                void reload().catch(() => {})
              }}
            />
            <section className="grid gap-3 border-t border-border pt-6" aria-labelledby="your-requests">
              <h2 id="your-requests" className="text-lg font-bold tracking-tight text-foreground">
                {t('mobile.requests.yours')}
              </h2>
              {other && !theirs ? (
                <p role="status" className="kryo-radius border border-border bg-secondary/40 px-4 py-3 text-xs leading-relaxed text-muted-foreground">
                  <span className="font-bold text-foreground">{other.title}</span>: {stateWord(i18n, other.state, other.stateLabel)}.{other.reason ? ` ${other.reason}` : ''}
                  {other.waiting ? ` ${t('mobile.requests.youAreWaiting')}` : ''}
                </p>
              ) : null}
              <MyRequests token={token} requests={mine.requests} picked={picked} onChange={() => void reload().catch(() => {})} />
            </section>
            <RequestedGames token={token} onChange={() => void reload().catch(() => {})} />
          </>
        ) : null}
      </div>
    </div>
  )
}

/* ── The form ────────────────────────────────────────────── */

/** How long typing has to pause before the lookup runs by itself. */
const AUTO_LOOKUP_MS = 700
/** Shorter than this, a Steam title search is mostly noise. */
const AUTO_LOOKUP_MIN = 3

const stepCls = 'text-[10px] font-bold uppercase tracking-[0.25em] text-foreground'
const linkCls = 'text-primary underline-offset-2 hover:underline focus-visible:underline'
const quietCls = 'text-[10px] uppercase tracking-[0.2em] text-muted-foreground'

function RequestForm({
  token,
  openLimit,
  initialTarget,
  initialPrefill,
  initialQuery,
  onTarget,
  onSent,
}: {
  token: string
  openLimit: number
  /** Opened from a game's page: the form starts as an update request for it. */
  initialTarget: Listing | null
  initialPrefill: UpdatePrefill | null
  initialQuery: string
  /** The form became an update request for this listing, or a new request again (null). */
  onTarget: (target: Listing | null) => void
  /** A request was made (or joined): its slug, to point it out below. */
  onSent: (slug: string) => void
}) {
  const i18n = useI18n()
  const { t } = i18n
  const { toast, fail, push } = useApp()
  const [query, setQuery] = useState(initialQuery)
  const [resolved, setResolved] = useState<SteamGame | null>(
    initialTarget?.steamAppid ? { steamAppid: Number(initialTarget.steamAppid), title: initialTarget.title, cover: initialTarget.cover, year: null } : null,
  )
  const [title, setTitle] = useState(initialTarget?.title ?? '')
  const [note, setNote] = useState(initialTarget ? (initialPrefill?.note ?? '') : '')
  const [looking, setLooking] = useState(false)
  const [saving, setSaving] = useState(false)

  // Update mode. `target` is the listing being asked about; its presence is the mode.
  const [target, setTarget] = useState<Listing | null>(initialTarget)
  const [wantVersion, setWantVersion] = useState(initialTarget ? (initialPrefill?.wantVersion ?? '') : '')
  // The prefill only describes the listing it was built for.
  const prefill = target && initialTarget && target.slug === initialTarget.slug ? initialPrefill : null

  const [inCatalog, setInCatalog] = useState<Listing | null>(null)
  const [declined, setDeclined] = useState<{ decline: Decline; prompt: RerequestPrompt } | null>(null)
  const [byName, setByName] = useState(false)

  // `looked` is the text the lookup last answered, `seq` drops an answer that
  // arrives after a newer question, `autoTitle` is the title the lookup wrote
  // (the reader's own edit is never replaced).
  const looked = useRef('')
  const seq = useRef(0)
  const autoTitle = useRef('')
  const [queryProblem, setQueryProblem] = useState<string | null>(null)
  const [notOnSteam, setNotOnSteam] = useState<string | null>(null)
  const [byNameOk, setByNameOk] = useState(false)
  const [listedHint, setListedHint] = useState<Listing | null>(null)
  const [closeHint, setCloseHint] = useState<CloseGame | null>(null)
  const [otherEdition, setOtherEdition] = useState<CloseGame | null>(null)
  const [notThis, setNotThis] = useState(false)
  const [declinedHint, setDeclinedHint] = useState<Decline | null>(null)
  const [others, setOthers] = useState<{ steamAppid: number; title: string }[]>([])
  const [foundByName, setFoundByName] = useState(false)

  useEffect(() => onTarget(target), [target, onTarget])

  const kind = target ? 'update' : 'new'
  // A starting line the reader has not added to says nothing the listing does not already say.
  const noteUntouched = Boolean(prefill && !prefill.evidence && note.trim() === prefill.note.trim())
  const noteTooShort = kind === 'update' && (noteUntouched || note.trim().length < UPDATE_NOTE_MIN)

  const openGame = (slug: string) => push({ kind: 'game', slug })

  /** Switch into update mode against a listing, from the dialog. */
  function askForUpdate(game: Listing) {
    setTarget(game)
    setInCatalog(null)
    setTitle(game.title)
    setResolved((current) => current ?? (game.steamAppid ? { steamAppid: Number(game.steamAppid), title: game.title, cover: game.cover, year: null } : null))
    toast(t('mobile.requests.switchedToUpdate'))
  }

  function leaveUpdateMode() {
    // Only the text the form put there goes; anything the reader wrote stays.
    if (prefill && note.trim() === prefill.note.trim()) setNote('')
    setTarget(null)
    setWantVersion('')
  }

  /**
   * Ask kryo.to what was typed. `auto` is the lookup running by itself as the
   * reader types: it stays quiet (no toasts, no dialog over a half-typed word)
   * and only fills the form in. The button answers out loud.
   */
  async function lookup(auto = false, text?: string) {
    const q = (text ?? query).trim()
    if (!q) return
    looked.current = q
    const mine = ++seq.current
    setLooking(true)
    try {
      const data = await askLookup(token, q)
      if (mine !== seq.current) return
      setQueryProblem(null)
      setDeclinedHint(data.declined ?? null)
      setCloseHint(data.close ?? null)
      setOtherEdition(data.other ?? null)
      setNotThis(false)
      setOthers(data.others ?? [])
      setFoundByName(Boolean(data.game) && !isSteamRef(q))
      const writable = !title.trim() || title === autoTitle.current
      if (data.game) {
        setResolved(data.game)
        setTitle(data.game.title)
        autoTitle.current = data.game.title
        setNotOnSteam(null)
      } else {
        setResolved(null)
        if (writable) {
          setTitle(q)
          autoTitle.current = q
        }
        // One already on Kryoto needs no Steam page: "No Steam game found" beside "already on kryo.to" says both.
        setNotOnSteam(data.listed ? null : q)
      }
      // The catalog answer first: it changes what this form is for.
      if (data.listed) {
        if (auto && !isSteamRef(q)) setListedHint(data.listed)
        else setInCatalog(data.listed)
        return
      }
      setListedHint(null)
      if (!auto && data.game) toast(t('mobile.requests.found', { title: data.game.title }))
    } catch (e) {
      if (mine !== seq.current) return
      const said = fail(e)
      // A link that is not a Steam game's: kryo.to's own sentence, under the box.
      if (e instanceof ApiError && (e.data as { reason?: string } | undefined)?.reason === 'not_steam_link') {
        setQueryProblem(said)
        setResolved(null)
        setNotOnSteam(null)
      } else if (!auto) toast(said)
    } finally {
      if (mine === seq.current) setLooking(false)
    }
  }

  // The lookup runs once typing pauses, and straight away for text that
  // arrived with the page (a search that found nothing) or a pasted link.
  useEffect(() => {
    if (target) return
    const q = query.trim()
    if (q.length < AUTO_LOOKUP_MIN || q === looked.current) return
    const now = q === initialQuery || isSteamRef(q) || hasLink(q)
    const timer = window.setTimeout(() => void lookup(true), now ? 0 : AUTO_LOOKUP_MS)
    return () => window.clearTimeout(timer)
    // `lookup` reads the latest state itself; re-arming on it would re-run the timer on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, target])

  function submit() {
    if (!title.trim()) return toast(t('mobile.requests.giveTitle'))
    if (!target && !resolved && queryProblem) return toast(queryProblem)
    if (kind === 'update' && !wantVersion.trim()) return toast(t('mobile.requests.sayVersion'))
    if (noteTooShort) {
      return toast(noteUntouched ? t('mobile.requests.noteAddChanges') : t('mobile.requests.noteTooShort', { min: UPDATE_NOTE_MIN }))
    }
    // Not tied to a Steam page: asked once, so it is a choice and not a slip.
    if (!target && !resolved && !byNameOk) return setByName(true)
    return send(null)
  }

  /** Open the request; `rerequest` is the answer to the declined dialog. */
  async function send(rerequest: { declineId: string; explanation: string } | null) {
    setSaving(true)
    try {
      const { status, answer } = await openRequest(token, {
        title,
        note,
        kind,
        targetSlug: target?.slug ?? null,
        wantVersion: wantVersion.trim() || null,
        steamAppid: resolved?.steamAppid ?? null,
        cover: resolved?.cover ?? target?.cover ?? null,
        year: resolved?.year ?? null,
        rerequest,
        notThis,
      })
      // A collision is not a failure: each has somewhere to send them.
      if (status === 409) {
        if (answer.reason === 'in_catalog' && answer.game) return setInCatalog(answer.game)
        if (answer.reason === 'close_match' && answer.close) return setCloseHint(answer.close)
        if (answer.reason === 'previously_declined' && answer.decline && answer.prompt) return setDeclined({ decline: answer.decline, prompt: answer.prompt })
        return toast(answer.error ?? t('mobile.requests.openFailed'))
      }
      if (!answer.request) return toast(answer.error ?? t('mobile.requests.openFailed'))
      setDeclined(null)
      toast(
        answer.joined
          ? answer.alreadyWaiting
            ? t('mobile.requests.alreadyWaiting')
            : t('mobile.requests.alreadyOnList')
          : rerequest
            ? t('mobile.requests.sentRerequest')
            : t('mobile.requests.requested'),
      )
      // Done: the form is ready for the next one, and the request is in Your requests below it.
      setQuery('')
      setTitle('')
      setNote('')
      setResolved(null)
      setTarget(null)
      setWantVersion('')
      setNotOnSteam(null)
      setByNameOk(false)
      setListedHint(null)
      setCloseHint(null)
      setDeclinedHint(null)
      setOthers([])
      looked.current = ''
      autoTitle.current = ''
      onSent(answer.request.slug)
    } catch (e) {
      toast(fail(e))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="grid gap-6">
      {/* What is being asked. Only in update mode: otherwise there is one kind of request. */}
      {target ? (
        <section className="kryo-radius flex items-start gap-3 border border-primary/40 bg-primary/5 p-4">
          <RotateCcw className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
          <div className="grid min-w-0 flex-1 gap-1">
            <p className="text-[10px] uppercase tracking-[0.25em] text-primary">{t('mobile.requests.updateRequest')}</p>
            <p className="text-sm font-bold text-foreground [overflow-wrap:anywhere]">{target.title}</p>
            <p className="text-xs text-muted-foreground">
              {t('mobile.requests.onSiteNow')} <span className="kryo-ascii-art text-foreground">{target.version || t('mobile.requests.noVersion')}</span>
              {' · '}
              <button type="button" className={linkCls} onClick={() => openGame(target.slug)}>
                {t('mobile.requests.openListing')}
              </button>
            </p>
            {prefill?.evidence ? <p className="text-xs text-muted-foreground">{t('mobile.requests.prefillNote')}</p> : null}
            {prefill?.notice ? <p className="text-xs text-warning">{prefill.notice}</p> : null}
          </div>
          <button type="button" onClick={leaveUpdateMode} className={cn(quietCls, 'shrink-0')}>
            {t('common.cancel')}
          </button>
        </section>
      ) : null}

      {/* Step 1: identify the game. Hidden in update mode: the listing is named above. */}
      {!target ? (
        <section className="grid gap-3">
          <div className="grid gap-1">
            <label htmlFor="request-lookup" className={stepCls}>
              {t('mobile.requests.stepFind')}
            </label>
            <Note>{t('mobile.requests.findHint')}</Note>
          </div>
          <div className="flex gap-2">
            <input
              id="request-lookup"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value)
                // A new question: the old answer's warnings no longer apply.
                setQueryProblem(null)
                setNotOnSteam(null)
                setByNameOk(false)
                setListedHint(null)
                setOtherEdition(null)
                setDeclinedHint(null)
                setOthers([])
                setFoundByName(false)
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  void lookup()
                }
              }}
              placeholder="https://store.steampowered.com/app/..."
              enterKeyHint="search"
              autoCapitalize="off"
              autoCorrect="off"
              className={cn(inputCls, 'min-w-0 flex-1')}
            />
            <Button busy={looking} disabled={!query.trim()} onClick={() => void lookup(false)}>
              <Search className="size-3" />
              {t('mobile.requests.lookUp')}
            </Button>
          </div>

          {queryProblem ? (
            <div role="status" className="kryo-radius flex items-start gap-3 border border-warning/50 bg-warning/5 p-3">
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
              <p className="min-w-0 flex-1 text-xs text-foreground [overflow-wrap:anywhere]">{queryProblem}</p>
            </div>
          ) : null}

          {resolved ? (
            <div className="kryo-radius flex items-center gap-3 border border-primary/40 bg-primary/5 p-3">
              <Poster src={resolved.cover} title={resolved.title} className="w-12 shrink-0" small />
              <div className="grid min-w-0 flex-1 gap-0.5">
                <p className="truncate text-sm font-bold text-foreground">{resolved.title}</p>
                <p className={quietCls}>
                  {t('mobile.requests.appid', { id: String(resolved.steamAppid) })}
                  {resolved.year ? ` · ${resolved.year}` : ''}
                </p>
              </div>
              <button type="button" onClick={() => setResolved(null)} className={cn(quietCls, 'shrink-0')}>
                {t('library.sidebar.clear')}
              </button>
            </div>
          ) : null}

          {otherEdition && resolved ? (
            <p role="status" className="text-xs text-muted-foreground">
              <T
                k="mobile.requests.otherEdition"
                vars={{ title: otherEdition.title }}
                tags={{
                  link: (c) => (
                    <button type="button" className={linkCls} onClick={() => openGame(otherEdition.slug)}>
                      {c}
                    </button>
                  ),
                }}
              />
            </p>
          ) : null}

          {resolved?.notSold ? (
            <p role="status" className="text-xs text-muted-foreground">
              {t('mobile.requests.notSold')}
            </p>
          ) : null}

          {resolved && foundByName ? (
            <div className="grid gap-1 text-xs text-muted-foreground">
              {others.length > 0 ? (
                <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span>{t('mobile.requests.notThisOne')}</span>
                  {others.map((o) => (
                    <button
                      key={o.steamAppid}
                      type="button"
                      className={cn(linkCls, 'text-left')}
                      onClick={() => {
                        setQuery(String(o.steamAppid))
                        void lookup(false, String(o.steamAppid))
                      }}
                    >
                      {o.title}
                    </button>
                  ))}
                </p>
              ) : null}
              <p>{t('mobile.requests.olderVersion')}</p>
            </div>
          ) : null}

          {listedHint ? (
            <Hint>
              <p className="min-w-0 flex-1 basis-full">
                <T k="mobile.requests.alreadyOnSite" vars={{ title: listedHint.title }} tags={{ b: (c) => <span className="font-bold text-foreground">{c}</span>, m: (c) => <span className="text-muted-foreground">{c}</span> }} />
              </p>
              <button type="button" className={linkCls} onClick={() => openGame(listedHint.slug)}>
                {t('mobile.requests.openIt')}
              </button>
              <button type="button" className={quietCls} onClick={() => setInCatalog(listedHint)}>
                {t('mobile.requests.askForUpdate')}
              </button>
            </Hint>
          ) : null}

          {closeHint && !listedHint ? (
            <Hint>
              <p className="min-w-0 flex-1 basis-full">
                <T k="mobile.requests.didYouMean" vars={{ title: closeHint.title }} tags={{ b: (c) => <span className="font-bold text-foreground">{c}</span>, m: (c) => <span className="text-muted-foreground">{c}</span> }} />
              </p>
              <button type="button" className={linkCls} onClick={() => openGame(closeHint.slug)}>
                {t('mobile.requests.openIt')}
              </button>
              <button
                type="button"
                className={quietCls}
                onClick={() => {
                  setCloseHint(null)
                  setNotThis(true)
                }}
              >
                {t('mobile.requests.differentGame')}
              </button>
            </Hint>
          ) : null}

          {declinedHint && declinedHint.standing ? (
            <div role="status" className="kryo-radius grid gap-1 border border-border p-3 text-xs">
              <p className="text-foreground">
                <T k="mobile.requests.cannotRequestNow" vars={{ title: declinedHint.title }} tags={{ b: (c) => <span className="font-bold">{c}</span>, m: (c) => <span className="text-muted-foreground">{c}</span> }} />
              </p>
              {declinedHint.noRerequestNote ? (
                <p className="text-muted-foreground">
                  <RichText text={declinedHint.noRerequestNote} />
                </p>
              ) : null}
            </div>
          ) : declinedHint && !listedHint ? (
            <div role="status" className="kryo-radius grid gap-1 border border-destructive/40 p-3 text-xs">
              <p className="text-foreground">
                <T
                  k={declinedHint.reason ? 'mobile.requests.declinedOnBecause' : 'mobile.requests.declinedOn'}
                  vars={{ title: declinedHint.title, date: declinedHint.declinedAt.slice(0, 10), reason: declinedHint.reason ? midSentence(i18n, rejectReason(i18n, declinedHint.reason)) : '' }}
                  tags={{ b: (c) => <span className="font-bold">{c}</span>, m: (c) => <span className="text-muted-foreground">{c}</span> }}
                />
              </p>
              <p className="text-muted-foreground">
                {declinedHint.noRerequest ? t('mobile.requests.closedForGood') : t('mobile.requests.canStillAsk')}
              </p>
            </div>
          ) : null}

          {notOnSteam && !resolved && !byNameOk && !looking && !queryProblem ? (
            <div role="status" className="kryo-radius flex items-start gap-3 border border-warning/50 bg-warning/5 p-3">
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
              <div className="grid min-w-0 flex-1 gap-2">
                <p className="text-xs text-foreground [overflow-wrap:anywhere]">{t('mobile.requests.noSteamGame', { query: notOnSteam })}</p>
                <p className="text-xs text-muted-foreground">
                  {t('mobile.requests.checkSpelling')}
                </p>
                <button type="button" onClick={() => setByNameOk(true)} className="justify-self-start text-left text-[10px] uppercase tracking-[0.2em] text-primary">
                  {t('mobile.requests.notOnSteam')}
                </button>
              </div>
            </div>
          ) : null}
        </section>
      ) : null}

      {/* Step 2: the request itself */}
      <section className="grid gap-4 border-t border-border pt-6">
        <div className="grid gap-2">
          <label htmlFor="request-title" className={stepCls}>
            {t('mobile.requests.stepTitle', { step: target ? 1 : 2 })}
          </label>
          <input
            id="request-title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={140}
            // In update mode the title is the listing's: editing it would let the request drift from the game it points at.
            readOnly={Boolean(target)}
            placeholder={t('mobile.requests.titlePlaceholder')}
            className={cn(inputCls, target && 'text-muted-foreground')}
          />
        </div>

        {target ? (
          <div className="grid gap-2">
            <label htmlFor="request-want" className={stepCls}>
              {t('mobile.requests.stepWant')} <span className="ms-2 text-primary">{t('mobile.requests.required')}</span>
            </label>
            <Note>{t('mobile.requests.updateHint.want')}</Note>
            <input
              id="request-want"
              value={wantVersion}
              onChange={(e) => setWantVersion(e.target.value)}
              maxLength={80}
              placeholder={t('mobile.requests.wantPlaceholder')}
              autoCapitalize="off"
              autoCorrect="off"
              className={inputCls}
            />
          </div>
        ) : null}

        <div className="grid gap-2">
          <p className={stepCls}>
            {t(target ? 'mobile.requests.stepChanged' : 'mobile.requests.stepInfo')} {target ? <span className="ms-2 text-primary">{t('mobile.requests.required')}</span> : <span className="ms-2 font-normal text-muted-foreground">{t('mobile.requests.optional')}</span>}
          </p>
          <Note>
            {target
              ? t('mobile.requests.updateHint.note')
              : t('mobile.requests.infoHint')}
          </Note>
          <RichField value={note} onChange={setNote} max={2000} rows={4} placeholder={target ? undefined : t('mobile.requests.infoPlaceholder')} label={target ? t('mobile.requests.noteLabel') : t('game.page.info')} />
          {target ? (
            <p className={cn('text-right text-[10px] tabular-nums', noteTooShort ? 'text-destructive' : 'text-muted-foreground')}>
              {noteUntouched ? t('mobile.requests.addAfterFirstLine') : `${note.trim().length}/${UPDATE_NOTE_MIN}`}
            </p>
          ) : null}
        </div>
      </section>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-border pt-6">
        <Button variant="primary" busy={saving} onClick={submit}>
          {target ? t('mobile.requests.askForTheUpdate') : t('mobile.requests.requestIt')}
        </Button>
        {openLimit > 0 ? <Caption>{t('mobile.requests.openLimit', { count: openLimit })}</Caption> : null}
      </div>

      <InCatalogSheet game={inCatalog} onClose={() => setInCatalog(null)} onUpdate={askForUpdate} onOpen={openGame} />
      <DeclinedSheet state={declined} busy={saving} onClose={() => setDeclined(null)} onSubmit={(declineId, explanation) => void send({ declineId, explanation })} />
      <Sheet open={byName} onClose={() => setByName(false)} title={t('mobile.requests.notIdentifiedTitle')}>
        <Note className="px-1 pb-2">
          {t('mobile.requests.notIdentifiedMessage')}
        </Note>
        <div className="flex flex-wrap gap-2 px-1">
          <Button
            variant="primary"
            onClick={() => {
              setByNameOk(true)
              setByName(false)
              void send(null)
            }}
          >
            {t('mobile.requests.requestByName')}
          </Button>
          <Button onClick={() => setByName(false)}>{t('mobile.requests.goBack')}</Button>
        </div>
      </Sheet>
    </div>
  )
}

/** One answer under the game box, with what can be done about it. */
function Hint({ children }: { children: ReactNode }) {
  return <div className="kryo-radius flex flex-wrap items-center gap-x-4 gap-y-2 border border-border p-3 text-xs">{children}</div>
}

/** Already on Kryoto: read the listing, or ask for it to be updated (the site's duplicate dialog). */
function InCatalogSheet({ game, onClose, onUpdate, onOpen }: { game: Listing | null; onClose: () => void; onUpdate: (game: Listing) => void; onOpen: (slug: string) => void }) {
  const { t, language } = useI18n()
  // Kept while the sheet closes, so its words do not blank first.
  const [shown, setShown] = useState(game)
  useEffect(() => {
    if (game) setShown(game)
  }, [game])
  if (!shown) return null
  return (
    <Sheet open={!!game} onClose={onClose} title={t('mobile.requests.alreadyOnKryotoTitle')}>
      <div className="grid gap-4 px-1">
        <Note>{t('mobile.requests.alreadyOnKryotoBody')}</Note>
        <div className="flex gap-3">
          <Poster src={siteUrl(shown.cover)} title={shown.title} className="w-16 shrink-0" small />
          <div className="grid min-w-0 flex-1 content-start gap-2">
            <p className="text-sm font-bold leading-tight text-foreground [overflow-wrap:anywhere]">{shown.title}</p>
            <dl className="grid gap-1 text-[11px]">
              {shown.version ? <Row label={t('mobile.requests.rowOnSite')} value={shown.version} /> : null}
              {shown.updatedAt ? <Row label={t('mobile.requests.rowLastUpdated')} value={new Date(shown.updatedAt).toLocaleDateString(dateLocale(language), { dateStyle: 'medium' })} /> : null}
              {shown.steamAppid ? <Row label={t('mobile.requests.appId')} value={shown.steamAppid} /> : null}
            </dl>
          </div>
        </div>
        <p className="border-s-2 border-primary/50 ps-3 text-xs leading-relaxed text-muted-foreground">
          {t('mobile.requests.ifTheBuildHereIs')}
        </p>
        <div className="grid gap-2">
          <Button variant="primary" onClick={() => onUpdate(shown)}>
            <RotateCcw className="size-3" />
            {t('mobile.requests.requestAnUpdate')}
          </Button>
          <Button
            onClick={() => {
              onClose()
              // Once the sheet's own history entry is gone (parts.tsx useBackCloses): that pop would close the page this opens.
              window.addEventListener('popstate', () => window.setTimeout(() => onOpen(shown.slug), 0), { once: true })
            }}
          >
            <LibraryIcon className="size-3" />
            {t('mobile.requests.openTheGame')}
          </Button>
        </div>
      </div>
    </Sheet>
  )
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-[9px] uppercase tracking-[0.2em] text-muted-foreground">{label}</dt>
      <dd className="kryo-ascii-art min-w-0 truncate text-[11px] text-foreground">{value}</dd>
    </div>
  )
}

/** Who declined it: their profile, or "staff" when they keep their identity private (kryo.to masks it). */
function DecidedBy({ by }: { by: Decline['decidedBy'] }) {
  const t = useT()
  if (!by?.username) return <span>{t('mobile.requests.staff')}</span>
  return (
    <ProfileLink username={by.username} className="text-foreground underline-offset-2 hover:underline">
      <TeamName username={by.username}>{by.name}</TeamName>
    </ProfileLink>
  )
}

/** The decision: reason, note, who and when, and whether it can come back. */
function Decision({ decline }: { decline: Decline }) {
  const i18n = useI18n()
  const { t } = i18n
  if (decline.standing) {
    return (
      <p className="flex items-start gap-1.5 border-s-2 border-border ps-3 text-xs text-foreground">
        <Ban className="mt-0.5 size-3 shrink-0 text-muted-foreground" aria-hidden />
        <span>
          {t('mobile.requests.thisCannotBeRequestedRight')}{decline.noRerequestNote ? <> <RichText text={decline.noRerequestNote} /></> : null}
        </span>
      </p>
    )
  }
  const note = decline.note?.trim() || (decline.reason ? rejectBlurb(i18n, decline.reason) : '')
  return (
    <div className="grid gap-1 border-s-2 border-destructive/60 ps-3">
      <p className="text-[9px] uppercase tracking-[0.2em] text-destructive">
        {t('mobile.requests.declinedTag')} · {decline.reason ? rejectReason(i18n, decline.reason) : t('mobile.requests.state.declined')}
        {decline.timesDeclined > 1 ? ` · ${t('mobile.requests.timesDeclined', { count: decline.timesDeclined })}` : ''}
      </p>
      {note ? (
        <p className="whitespace-pre-line break-words text-xs leading-relaxed text-muted-foreground">
          <RichText text={note} />
        </p>
      ) : null}
      <p className="text-[10px] text-muted-foreground">
        <T k="mobile.requests.decidedByOn" vars={{ date: decline.declinedAt.slice(0, 10) }} tags={{ who: () => <DecidedBy by={decline.decidedBy} /> }} />
      </p>
      {decline.noRerequest ? (
        <p className="flex items-start gap-1.5 pt-1 text-[11px] text-foreground">
          <Ban className="mt-0.5 size-3 shrink-0 text-destructive" aria-hidden />
          <span>
            {t('mobile.requests.closedForGoodItCannot')}{decline.noRerequestNote ? <> <RichText text={decline.noRerequestNote} /></> : null}
          </span>
        </p>
      ) : null}
    </div>
  )
}

function DeclinedGame({ decline }: { decline: Decline }) {
  const i18n = useI18n()
  const { t } = i18n
  return (
    <div className="flex items-center gap-3">
      {decline.cover ? <Poster src={siteUrl(decline.cover)} title={decline.title} className="w-12 shrink-0" small /> : null}
      <div className="grid min-w-0 flex-1 gap-0.5">
        <p className="truncate text-sm font-bold text-foreground">{decline.title}</p>
        <p className={quietCls}>
          {t('mobile.requests.declinedWhen', { when: declineAge(i18n, decline.declinedAt) })}
          {decline.rerequestCount > 0 ? ` · ${t('mobile.requests.askedAgain', { count: decline.rerequestCount })}` : ''}
        </p>
      </div>
      {decline.noRerequest ? <Ban className="size-4 shrink-0 text-destructive" aria-hidden /> : null}
    </div>
  )
}

/**
 * The game was declined before (kryo.to components/requests/declined-modal.tsx).
 * kryo.to decides which of these it is; this only asks what it was told to ask:
 * a whole game (the decision, then why it deserves another look), an update
 * (one light question), or closed (for good, cooling down, the weekly limit).
 */
function DeclinedSheet({
  state,
  busy,
  onClose,
  onSubmit,
}: {
  state: { decline: Decline; prompt: RerequestPrompt } | null
  busy: boolean
  /** "Don't request": nothing is sent. */
  onClose: () => void
  onSubmit: (declineId: string, explanation: string) => void
}) {
  const i18n = useI18n()
  const { t } = i18n
  const [shown, setShown] = useState(state)
  const [explaining, setExplaining] = useState(false)
  const [text, setText] = useState('')
  useEffect(() => {
    if (!state) return
    // A new decline starts over; the same one coming back (too short) keeps what was written.
    if (state.decline.id !== shown?.decline.id) {
      setText('')
      setExplaining(state.prompt.kind === 'too_short')
    }
    setShown(state)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state])
  if (!shown) return null
  const { decline, prompt } = shown
  const open = !!state

  if (prompt.kind === 'blocked' || prompt.kind === 'cooldown' || prompt.kind === 'limit') {
    return (
      <Sheet open={open} onClose={onClose} title={prompt.kind === 'blocked' ? t('mobile.requests.blockedTitle') : prompt.kind === 'cooldown' ? t('mobile.requests.cooldownTitle') : t('mobile.requests.limitTitle')}>
        <div className="grid gap-4 px-1">
          <Note>
            {prompt.kind === 'blocked'
              ? t('mobile.requests.blockedBody')
              : prompt.kind === 'cooldown'
                ? t('mobile.requests.cooldownBody', { date: prompt.until.slice(0, 10) })
                : t('mobile.requests.limitBody', { count: prompt.perWeek })}
          </Note>
          <DeclinedGame decline={decline} />
          <Decision decline={decline} />
          <Button className="justify-self-start" onClick={onClose}>
            {t('mobile.requests.backToRequests')}
          </Button>
        </div>
      </Sheet>
    )
  }

  const light = prompt.mode === 'light'
  const length = text.trim().length
  const short = length < prompt.minChars
  const counter = short ? `${length}/${prompt.minChars}` : t('mobile.requests.enoughToSend')
  const choices = (sendLabel: string, onSend: () => void, disabled: boolean) => (
    <div className="flex flex-wrap gap-2">
      <Button onClick={onClose}>{t('mobile.requests.dontRequest')}</Button>
      <Button variant="primary" busy={busy} disabled={disabled} onClick={onSend}>
        {sendLabel}
      </Button>
    </div>
  )
  const send = () => {
    if (!short && !busy) onSubmit(decline.id, text.trim())
  }

  if (light) {
    const reason = decline.reason ? midSentence(i18n, rejectReason(i18n, decline.reason)) : t('mobile.requests.noReasonGiven')
    return (
      <Sheet open={open} onClose={onClose} title={t('mobile.requests.differentNowTitle')}>
        <div className="grid gap-4 px-1">
          <Note>
            {t('mobile.requests.updateDeclinedWhen', { when: declineAge(i18n, decline.declinedAt), reason })}
            {decline.note ? (
              <>
                : <RichText text={decline.note} />
              </>
            ) : (
              '.'
            )}
          </Note>
          <FieldRow label={t('mobile.requests.whatChanged')} counter={counter}>
            <RichField value={text} onChange={setText} max={500} rows={2} placeholder={t('mobile.requests.whatChangedPlaceholder')} label={t('mobile.requests.whatChanged')} />
          </FieldRow>
          <p className="text-[10px] text-muted-foreground">
            <T k="mobile.requests.declinedBy" vars={{ date: decline.declinedAt.slice(0, 10) }} tags={{ who: () => <DecidedBy by={decline.decidedBy} /> }} />
          </p>
          {choices(t('mobile.requests.yesSendIt'), send, short)}
        </div>
      </Sheet>
    )
  }

  return (
    <Sheet open={open} onClose={onClose} title={t('mobile.requests.declinedBeforeTitle')}>
      <div className="grid gap-4 px-1">
        <Note>{t('mobile.requests.declinedBeforeBody')}</Note>
        <DeclinedGame decline={decline} />
        <Decision decline={decline} />
        {explaining ? (
          <FieldRow label={t('mobile.requests.whyAgain')} counter={counter} hint={t('mobile.requests.whyAgainHint')}>
            <RichField value={text} onChange={setText} max={4000} rows={6} label={t('mobile.requests.whyAgain')} />
          </FieldRow>
        ) : null}
        {explaining ? choices(t('mobile.requests.requestAnyway'), send, short) : choices(t('mobile.requests.requestAnyway'), () => setExplaining(true), false)}
      </div>
    </Sheet>
  )
}

/* ── Your requests ───────────────────────────────────────── */

/** The state's pill colour, from the palette's status tokens (the site's). */
const TONE: Record<RequestState, string> = {
  waiting: 'border-border text-muted-foreground',
  working: 'border-info/60 bg-info/10 text-info',
  release: 'border-warning/60 bg-warning/10 text-warning',
  files: 'border-warning/60 bg-warning/10 text-warning',
  blocked: 'border-warning/60 bg-warning/10 text-warning',
  delivered: 'border-success/60 bg-success/10 text-success',
  declined: 'border-destructive/50 bg-destructive/10 text-destructive',
}

const DONE: RequestState[] = ['delivered', 'declined']

/** "today", "3 days ago", "2 months ago" (the site's). */
function asked(t: Translator['t'], iso: string): string {
  const days = Math.floor((Date.now() - Date.parse(iso)) / 86_400_000)
  if (!Number.isFinite(days) || days < 1) return t('mobile.requests.agoToday')
  if (days < 60) return t('mobile.requests.agoDays', { count: days })
  return t('mobile.requests.agoMonths', { count: Math.floor(days / 30) })
}

/**
 * Each of the account's requests with one plain status, the reason in plain
 * words when it waits for something, and what can be done with it: speed it up
 * (a priority or a trial), stop waiting, or open the game once it is here.
 */
function MyRequests({ token, requests, picked, onChange }: { token: string; requests: MyRequest[]; picked: string | null; onChange: () => void }) {
  const t = useT()
  const open = requests.filter((r) => !DONE.includes(r.state))
  const done = requests.filter((r) => DONE.includes(r.state))
  if (requests.length === 0) {
    return (
      <Block>
        <p className="text-sm font-bold text-foreground">{t('mobile.requests.emptyTitle')}</p>
        <Note>{t('mobile.requests.emptyBody')}</Note>
      </Block>
    )
  }
  const list = (label: string, rows: MyRequest[]) => (
    <section className="grid gap-2">
      <h3 className="text-[10px] uppercase tracking-[0.25em] text-muted-foreground">{label}</h3>
      <ul className="divide-y divide-border border-y border-border">
        {rows.map((r) => (
          <RequestRow key={r.id} token={token} request={r} picked={picked === r.slug} onChange={onChange} />
        ))}
      </ul>
    </section>
  )
  return (
    <div className="grid gap-6">
      {open.length > 0 ? list(t('mobile.requests.listWaiting', { count: open.length }), open) : null}
      {done.length > 0 ? list(t('mobile.requests.listDone', { count: done.length }), done) : null}
    </div>
  )
}

function RequestRow({ token, request: r, picked, onChange }: { token: string; request: MyRequest; picked: boolean; onChange: () => void }) {
  const i18n = useI18n()
  const { t } = i18n
  const { push, toast, fail } = useApp()
  const [leaving, setLeaving] = useState(false)
  const [speeding, setSpeeding] = useState(false)
  const row = useRef<HTMLLIElement>(null)
  useEffect(() => {
    if (picked) row.current?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }, [picked])
  const live = !DONE.includes(r.state)
  const priorityOpen = ['open', 'queued', 'working'].includes(r.status) && !r.priority
  const game = r.gameSlug && (r.state === 'delivered' || r.kind === 'update') ? r.gameSlug : null
  const openGame = () => game && push({ kind: 'game', slug: game })

  return (
    <li ref={row} className={cn('flex gap-3 py-3', picked && 'bg-primary/5 outline outline-1 outline-primary/60')}>
      <Poster src={siteUrl(r.cover)} title={r.title} className="w-12 shrink-0 self-start" small />
      <div className="grid min-w-0 flex-1 content-start gap-1.5">
        <p className="text-sm [overflow-wrap:anywhere]">
          {game ? (
            <button type="button" onClick={openGame} className="text-start font-bold text-foreground underline-offset-2 hover:underline focus-visible:underline">
              {r.title}
            </button>
          ) : (
            <bdi className="font-bold text-foreground">{r.title}</bdi>
          )}
          {r.kind === 'update' ? <span className={cn(quietCls, 'ms-2')}>{t('mobile.requests.kind.update')}</span> : null}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <span className={cn('kryo-pill inline-flex items-center border px-2 py-px text-[10px] font-bold uppercase tracking-wider', TONE[r.state])}>{stateWord(i18n, r.state, r.stateLabel)}</span>
          {r.priority ? (
            <Tag tone={r.state === 'delivered' ? undefined : 'primary'}>
              {r.priority.sameDay ? <Truck className="size-3" aria-hidden /> : <Zap className="size-3" aria-hidden />}
              {r.priority.sameDay ? t('mobile.requests.badgeSameDay') : r.priority.trial ? t('mobile.requests.badgeOneDay') : t('mobile.requests.badgePriority')}
            </Tag>
          ) : null}
          {r.ahead != null && r.state === 'waiting' ? <span className="text-xs text-foreground">{placeText(t, r.ahead)}</span> : null}
          <span className="text-[10px] text-muted-foreground">{t('mobile.requests.asked', { when: asked(t, r.createdAt) })}</span>
        </div>
        {r.reason ? <p className="text-xs text-muted-foreground">{r.reason}</p> : null}
        {r.staffNote ? (
          <p className="text-xs text-muted-foreground [overflow-wrap:anywhere]">
            <RichText text={r.staffNote} />
          </p>
        ) : null}
        {r.priority && live ? <p className="text-[10px] uppercase tracking-[0.2em] text-primary">{promiseLabel(i18n, r.priority.sameDay, r.priority.dueAt)}</p> : null}
        {live ? (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 pt-0.5">
            {priorityOpen ? (
              <Button size="sm" onClick={() => setSpeeding(true)}>
                <Rocket className="size-3" />
                {t('mobile.requests.speedUp')}
              </Button>
            ) : null}
            {r.priority?.mine ? (
              <Button
                size="sm"
                variant="ghost"
                onClick={() =>
                  removePriority(token, r.slug)
                    .then(() => {
                      toast(t('mobile.requests.priorityRemoved'))
                      onChange()
                    })
                    .catch((e: unknown) => toast(fail(e)))
                }
              >
                <X className="size-3" />
                {t('mobile.requests.takePriorityOff')}
              </Button>
            ) : null}
            {r.canWithdraw ? (
              <Button size="sm" variant="ghost" onClick={() => setLeaving(true)}>
                {t('mobile.requests.withdraw')}
              </Button>
            ) : null}
          </div>
        ) : r.state === 'delivered' && game ? (
          <Button size="sm" variant="primary" className="justify-self-start" onClick={openGame}>
            {t('mobile.requests.openTheGame')}
            <ArrowRight className="size-3 rtl:-scale-x-100" />
          </Button>
        ) : null}
      </div>

      <Sheet open={leaving} onClose={() => setLeaving(false)} title={t('mobile.requests.withdrawTitle', { title: r.title })}>
        <Note className="px-1 pb-2">{t('mobile.requests.withdrawMessage')}</Note>
        <div className="flex flex-wrap gap-2 px-1">
          <Button
            variant="danger"
            onClick={() =>
              withdraw(token, r.slug)
                .then(() => {
                  setLeaving(false)
                  toast(t('mobile.requests.withdrawn'))
                  onChange()
                })
                .catch((e: unknown) => toast(fail(e)))
            }
          >
            {t('mobile.requests.withdraw')}
          </Button>
          <Button onClick={() => setLeaving(false)}>{t('mobile.requests.keepIt')}</Button>
        </div>
      </Sheet>
      <SpeedUpSheet open={speeding} onClose={() => setSpeeding(false)} token={token} request={r} onChange={onChange} />
    </li>
  )
}

/**
 * The two ways to put a request in front of the queue, as kryo.to has them
 * (components/requests/speed-up-menu.tsx): the Sponsor perk, and a one-day
 * delivery trial for anybody with one left. kryo.to says who may.
 */
function SpeedUpSheet({ open, onClose, token, request: r, onChange }: { open: boolean; onClose: () => void; token: string; request: MyRequest; onChange: () => void }) {
  const t = useT()
  const { me, toast, fail } = useApp()
  const [status, setStatus] = useState<Trials | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    if (!open) return
    let current = true
    setError(null)
    loadTrials(token)
      .then((t) => current && setStatus(t))
      .catch((e: unknown) => current && setError(fail(e)))
    return () => {
      current = false
    }
  }, [open, token, fail])
  const sponsor = me?.perks?.includes('priority_requests') ?? false
  const left = status && !status.live ? Math.max(0, status.allowance - status.used) : 0
  const go = (trial: boolean) =>
    prioritize(token, r.slug, trial)
      .then((promise) => {
        onClose()
        onChange()
        toast(promise?.sameDay ? t('mobile.requests.sameDayToast') : `${t(trial ? 'mobile.requests.oneDayToast' : 'mobile.requests.priorityToast')} ${promise?.reason ?? ''}`.trim())
      })
      .catch((e: unknown) => toast(fail(e)))
  return (
    <Sheet open={open} onClose={onClose} title={t('mobile.requests.speedUpLabel', { title: r.title })}>
      <div className="grid gap-3 px-1">
        {sponsor ? (
          <div className="grid gap-1.5">
            <Button variant="primary" className="justify-self-start" onClick={() => go(false)}>
              <Zap className="size-3" />
              {t('mobile.requests.makePriority')}
            </Button>
            <Note>{t('mobile.requests.makePriorityHint')}</Note>
          </div>
        ) : null}
        {left > 0 ? (
          <div className="grid gap-1.5">
            <Button variant={sponsor ? 'outline' : 'primary'} className="justify-self-start" onClick={() => go(true)}>
              <Truck className="size-3" />
              {t('mobile.requests.oneDayDelivery')}
            </Button>
            <Note>
              {t('mobile.requests.oneDayHint', { hours: 24, left })}
            </Note>
          </div>
        ) : null}
        <Status msg={error} />
        {!sponsor && left <= 0 && !error ? (
          <Note>{status ? t('mobile.requests.supportersHint') : t('mobile.requests.checkingTrials')}</Note>
        ) : null}
        <Button size="sm" variant="ghost" className="justify-self-start" onClick={() => void openExternal(`${API}/perks${sponsor ? '' : '#trials'}`)}>
          {t(sponsor ? 'mobile.requests.yourPerks' : left > 0 ? 'mobile.requests.yourTrials' : 'mobile.requests.seePerks')}
          <ExternalLink className="size-3" aria-label={t('mobile.game.opensKryoTo')} />
        </Button>
      </div>
    </Sheet>
  )
}

/* ── Requested games: the public list ────────────────────── */

const SORTS: Record<BoardTab, BoardSort[]> = {
  waiting: ['queue', 'longest', 'most', 'newest'],
  working: ['longest', 'most', 'newest'],
  held: ['longest', 'most', 'newest'],
  delivered: ['newest', 'most'],
}
/** Message keys. */
const TAB_LABEL: Record<BoardTab, string> = { waiting: 'mobile.requests.board.tabWaiting', working: 'mobile.requests.board.tabWorking', held: 'mobile.requests.board.tabHeld', delivered: 'mobile.requests.board.tabDelivered' }
const EMPTY_TAB: Record<BoardTab, string> = {
  waiting: 'mobile.requests.board.empty.waiting',
  working: 'mobile.requests.board.empty.working',
  held: 'mobile.requests.board.empty.held',
  delivered: 'mobile.requests.board.empty.delivered',
}
/** A message key. */
const sortLabel = (sort: BoardSort, tab: BoardTab) =>
  `mobile.requests.board.${sort === 'queue' ? 'nextUp' : sort === 'longest' ? 'sortLongest' : sort === 'most' ? 'sortMost' : tab === 'delivered' ? 'sortRecent' : 'sortNewest'}`

/**
 * Every game people asked for, in the order they are picked up (kryo.to's
 * components/requests/request-board.tsx): tabs by state with their counts,
 * an order, a title search, and a page more at a time. Each entry is a game
 * with its state, how close it is, and a bare number of people waiting;
 * nobody is named. "I want this too" adds this account to those waiting, the
 * same as asking for it; a guest signs in first. Signed in, `token` lets
 * kryo.to say which ones this account waits for.
 */
function RequestedGames({ token, onChange }: { token: string | null; onChange?: () => void }) {
  const { t, language } = useI18n()
  const { fail } = useApp()
  const [data, setData] = useState<Board | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [q, setQ] = useState('')
  const [loading, setLoading] = useState(false)
  const [more, setMore] = useState(false)
  const asked = useRef(0)
  const view = useRef<{ tab: BoardTab; sort: BoardSort }>({ tab: 'waiting', sort: 'queue' })

  const load = useCallback(
    async (next: { tab: BoardTab; sort: BoardSort; q: string; page: number }, append = false) => {
      const id = ++asked.current
      view.current = { tab: next.tab, sort: next.sort }
      if (append) setMore(true)
      else setLoading(true)
      try {
        const page = await loadBoard(token, next)
        if (id !== asked.current) return
        setError(null)
        setData((was) => (append && was ? { ...page, requests: [...was.requests, ...page.requests] } : page))
      } catch (e) {
        if (id === asked.current) setError(fail(e))
      } finally {
        if (id === asked.current) {
          setLoading(false)
          setMore(false)
        }
      }
    },
    [token, fail],
  )

  // The first page at once; a search a moment after the last key.
  const typed = q.trim()
  const first = useRef(true)
  useEffect(() => {
    const go = () => void load({ ...view.current, q: typed, page: 1 })
    if (first.current) {
      first.current = false
      go()
      return
    }
    const t = window.setTimeout(go, 250)
    return () => window.clearTimeout(t)
  }, [typed, load])

  const tab = data?.tab ?? view.current.tab
  const sort = data?.sort ?? view.current.sort
  const pickTab = (next: BoardTab) => void load({ tab: next, sort: SORTS[next].includes(sort) ? sort : (SORTS[next][0] ?? 'newest'), q: typed, page: 1 })
  const left = data ? Math.max(0, data.total - data.requests.length) : 0

  return (
    <section className="grid gap-3 border-t border-border pt-6" aria-labelledby="requested-games">
      <h2 id="requested-games" className="text-lg font-bold tracking-tight text-foreground">
        {t('mobile.requests.board.title')}
      </h2>
      <Note>{t('mobile.requests.board.blurb')}</Note>
      <Strip>
        {BOARD_TABS.map((b) => (
          <Chip key={b} active={tab === b} onClick={() => pickTab(b)}>
            {t(TAB_LABEL[b])}
            {data ? <span className="ms-1.5 tabular-nums opacity-70">{formatNumber(language, data.counts[b])}</span> : null}
          </Chip>
        ))}
      </Strip>
      <div className="relative">
        <Search className="pointer-events-none absolute start-3.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t('mobile.requests.board.searchPlaceholder')}
          aria-label={t('mobile.requests.board.searchLabel')}
          enterKeyHint="search"
          autoCapitalize="off"
          autoCorrect="off"
          className={cn(inputCls, 'h-10 ps-9 pe-11')}
        />
        {q ? (
          <button type="button" aria-label={t('shell.search.clear')} onClick={() => setQ('')} className="absolute end-0 top-1/2 grid size-11 -translate-y-1/2 place-items-center text-muted-foreground">
            <X className="size-3.5" aria-hidden />
          </button>
        ) : null}
      </div>
      {SORTS[tab].length > 1 ? (
        <Strip>
          {SORTS[tab].map((s) => (
            <Chip key={s} active={sort === s} onClick={() => void load({ tab, sort: s, q: typed, page: 1 })}>
              {t(sortLabel(s, tab))}
            </Chip>
          ))}
        </Strip>
      ) : null}
      {error ? <Notice title={t('mobile.requests.couldNotLoadTheList')} body={error} retry={() => void load({ tab, sort, q: typed, page: 1 })} /> : null}
      {!data && !error ? <Busy /> : null}
      {data ? (
        <>
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground" aria-live="polite">
            {loading ? <Cells className="size-3" /> : null}
            {t('mobile.requests.board.showing', { shown: data.requests.length, total: data.total })}
          </p>
          {data.requests.length === 0 && !loading ? (
            <Notice
              icon={<Search />}
              title={typed ? t('mobile.requests.board.emptySearch', { q: typed }) : t(EMPTY_TAB[tab])}
              body={typed ? t('mobile.requests.board.emptySearchHint') : t('mobile.requests.board.emptyHint')}
            />
          ) : (
            <ul className={cn('grid gap-2', loading && 'opacity-60')}>
              {data.requests.map((entry) => (
                <BoardEntry key={entry.slug} entry={entry} token={token} onChange={onChange} />
              ))}
            </ul>
          )}
          {left > 0 ? (
            <Button className="justify-self-center" disabled={more} onClick={() => void load({ tab, sort, q: typed, page: data.page + 1 }, true)}>
              {more ? <Cells className="size-3" /> : <ChevronDown className="size-3" aria-hidden />}
              {t('mobile.requests.showMore', { count: Math.min(24, left) })}
            </Button>
          ) : null}
        </>
      ) : null}
    </section>
  )
}

/** One game on the public list: never who asked or waits, only how many. */
function BoardEntry({ entry, token, onChange }: { entry: PublicRequest; token: string | null; onChange?: () => void }) {
  const i18n = useI18n()
  const { t } = i18n
  const { push, toast, fail, signIn } = useApp()
  const [youWait, setYouWait] = useState(!!entry.youWait)
  const [waiting, setWaiting] = useState(entry.waiting)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    setYouWait(!!entry.youWait)
    setWaiting(entry.waiting)
  }, [entry.youWait, entry.waiting])
  const open = entry.state !== 'delivered' && entry.state !== 'declined'
  const game = entry.gameSlug && entry.state === 'delivered' ? entry.gameSlug : null

  const join = async () => {
    if (!token) return signIn()
    setBusy(true)
    try {
      const { already } = await waitToo(token, entry.slug)
      setYouWait(true)
      if (!already) setWaiting((n) => n + 1)
      toast(t('mobile.requests.board.joined'))
      onChange?.()
    } catch (e) {
      toast(fail(e))
    } finally {
      setBusy(false)
    }
  }
  const leave = async () => {
    if (!token) return
    setBusy(true)
    try {
      await withdraw(token, entry.slug)
      setYouWait(false)
      setWaiting((n) => Math.max(1, n - 1))
      toast(t('mobile.requests.board.left'))
      onChange?.()
    } catch (e) {
      toast(fail(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <li className="kryo-radius flex gap-3 border border-border bg-card p-3">
      <Poster src={siteUrl(entry.cover)} title={entry.title} className="w-12 shrink-0 self-start" small />
      <div className="grid min-w-0 flex-1 content-start gap-1.5">
        <p className="text-sm [overflow-wrap:anywhere]">
          {game ? (
            <button type="button" onClick={() => push({ kind: 'game', slug: game })} className="text-start font-bold text-foreground underline-offset-2 hover:underline focus-visible:underline">
              {entry.title}
            </button>
          ) : (
            <bdi className="font-bold text-foreground">{entry.title}</bdi>
          )}
          {entry.year ? <span className="ms-2 text-xs tabular-nums text-muted-foreground"><bdi>{entry.year}</bdi></span> : null}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <span className={cn('kryo-pill inline-flex items-center border px-2 py-px text-[10px] font-bold uppercase tracking-wider', TONE[entry.state])}>{stateWord(i18n, entry.state, entry.stateLabel)}</span>
          {entry.ahead != null ? <span className="text-xs text-foreground">{placeText(t, entry.ahead)}</span> : null}
        </div>
        {entry.reason ? <p className="text-xs text-muted-foreground">{entry.reason}</p> : null}
        <p className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
          <span className="tabular-nums">{t('mobile.requests.board.waitingCount', { count: waiting })}</span>
          <span>{entry.deliveredAt ? t('mobile.requests.board.deliveredWhen', { when: asked(t, entry.deliveredAt) }) : t('mobile.requests.asked', { when: asked(t, entry.askedAt) })}</span>
        </p>
        {!open ? (
          game ? (
            <Button size="sm" variant="ghost" className="justify-self-start" onClick={() => push({ kind: 'game', slug: game })}>
              {t('mobile.requests.openTheGame')}
              <ArrowRight className="size-3 rtl:-scale-x-100" />
            </Button>
          ) : null
        ) : youWait ? (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="inline-flex items-center gap-1.5 text-xs text-foreground">
              <Check className="size-3.5 text-success" aria-hidden />
              {t('mobile.requests.board.youWait')}
            </span>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => void leave()}>
              {busy ? <Cells className="size-3" /> : null}
              {t('mobile.requests.board.stopWaiting')}
            </Button>
          </div>
        ) : (
          <Button size="sm" className="justify-self-start" disabled={busy} onClick={() => void join()}>
            {busy ? <Cells className="size-3" /> : <Bell className="size-3" aria-hidden />}
            {t('mobile.requests.board.wantToo')}
          </Button>
        )}
      </div>
    </li>
  )
}
