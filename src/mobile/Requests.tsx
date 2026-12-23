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
  REJECT_REASON,
  REJECT_REASON_BLURB,
  UPDATE_NOTE_MIN,
  declineAge,
  hasLink,
  isSteamRef,
  knownRequest,
  lookup as askLookup,
  myRequests,
  openRequest,
  placeText,
  prioritize,
  promiseLabel,
  removePriority,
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
        <PageHeader title="Request a game" onBack={back} />
        <div className="grid gap-6 p-4">
          <Notice title="Request a game" body="Ask for a game that is not on Kryoto yet. Paste its Steam link, and we tell you when it arrives.">
            <Button variant="primary" onClick={signIn}>
              Sign in to request a game
            </Button>
          </Notice>
          <RequestedGames token={null} />
        </div>
      </>
    )
  }

  return (
    <div className="flex min-h-full flex-col">
      <PageHeader title={target ? 'Ask for an update' : 'Request a game'} onBack={back} />
      <div className="grid gap-6 p-4">
        {error ? <Notice title="Could not load requests" body={error} retry={() => setAttempt((n) => n + 1)} /> : null}
        {older ? (
          <Notice title="Requests open on kryo.to" body="This kryo.to does not have requests for the app yet. Its own page does the same.">
            <Button
              variant="primary"
              onClick={() => void openExternal(`${API}/requests${update ? `?update=${encodeURIComponent(update)}` : q ? `?q=${encodeURIComponent(q.slice(0, 200))}` : ''}`)}
            >
              Request a game
              <ExternalLink className="size-3" aria-label="Opens kryo.to" />
            </Button>
          </Notice>
        ) : null}
        {!mine && !error && !older ? <Busy /> : null}
        {mine ? (
          <>
            <Note>{target ? `${target.title} is already here. Say which build you want and why, and we tell you when it is up.` : 'Paste a Steam link or search for the game, and we tell you when it arrives.'}</Note>
            {/* The rule kryo.to holds a request to, said before the form is filled in. */}
            {me && me.email && !me.emailVerifiedAt ? (
              <p role="status" className="kryo-radius border border-primary/60 bg-primary/5 px-4 py-3 text-xs leading-relaxed text-foreground">
                Verify your email before requesting a game.{' '}
                <button type="button" className="font-bold text-primary underline underline-offset-2" onClick={() => push({ kind: 'settings', section: 'account' })}>
                  Send a new link from Settings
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
                Your requests
              </h2>
              {other && !theirs ? (
                <p role="status" className="kryo-radius border border-border bg-secondary/40 px-4 py-3 text-xs leading-relaxed text-muted-foreground">
                  <span className="font-bold text-foreground">{other.title}</span>: {other.stateLabel}.{other.reason ? ` ${other.reason}` : ''}
                  {other.waiting ? ' You are waiting for it, and hear when it arrives.' : ''}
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
    toast('Switched to an update request. Say which build you want.')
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
      if (!auto && data.game) toast(`Found ${data.game.title}.`)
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
    if (!title.trim()) return toast('Give it a title.')
    if (!target && !resolved && queryProblem) return toast(queryProblem)
    if (kind === 'update' && !wantVersion.trim()) return toast('Say which version you are asking for.')
    if (noteTooShort) {
      return toast(noteUntouched ? 'Add to the note what the newer build changes, or how you know it exists.' : `Say what the newer build changes - at least ${UPDATE_NOTE_MIN} characters.`)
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
        return toast(answer.error ?? 'Could not open that request.')
      }
      if (!answer.request) return toast(answer.error ?? 'Could not open that request.')
      setDeclined(null)
      toast(
        answer.joined
          ? answer.alreadyWaiting
            ? 'You are already waiting for this one. We will tell you when it arrives.'
            : 'Already on our list. We will tell you when it arrives.'
          : rerequest
            ? 'Sent. Staff will see it next to their earlier decision.'
            : 'Requested. We will tell you when it arrives.',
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
            <p className="text-[10px] uppercase tracking-[0.25em] text-primary">Update request</p>
            <p className="text-sm font-bold text-foreground [overflow-wrap:anywhere]">{target.title}</p>
            <p className="text-xs text-muted-foreground">
              On the site now: <span className="kryo-ascii-art text-foreground">{target.version || 'no version recorded'}</span>
              {' · '}
              <button type="button" className={linkCls} onClick={() => openGame(target.slug)}>
                Open the listing
              </button>
            </p>
            {prefill?.evidence ? <p className="text-xs text-muted-foreground">Filled in from the listing and Steam's build record - check it, add anything you know, and send.</p> : null}
            {prefill?.notice ? <p className="text-xs text-warning">{prefill.notice}</p> : null}
          </div>
          <button type="button" onClick={leaveUpdateMode} className={cn(quietCls, 'shrink-0')}>
            Cancel
          </button>
        </section>
      ) : null}

      {/* Step 1: identify the game. Hidden in update mode: the listing is named above. */}
      {!target ? (
        <section className="grid gap-3">
          <div className="grid gap-1">
            <label htmlFor="request-lookup" className={stepCls}>
              1 - Find the game
            </label>
            <Note>Paste a Steam link or app ID, or type its name.</Note>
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
              Look up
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
                  appid {resolved.steamAppid}
                  {resolved.year ? ` · ${resolved.year}` : ''}
                </p>
              </div>
              <button type="button" onClick={() => setResolved(null)} className={cn(quietCls, 'shrink-0')}>
                Clear
              </button>
            </div>
          ) : null}

          {otherEdition && resolved ? (
            <p role="status" className="text-xs text-muted-foreground">
              We have{' '}
              <button type="button" className={linkCls} onClick={() => openGame(otherEdition.slug)}>
                {otherEdition.title}
              </button>
              , a different edition. You can still request this one.
            </p>
          ) : null}

          {resolved?.notSold ? (
            <p role="status" className="text-xs text-muted-foreground">
              This version is no longer sold on Steam. You can still request it.
            </p>
          ) : null}

          {resolved && foundByName ? (
            <div className="grid gap-1 text-xs text-muted-foreground">
              {others.length > 0 ? (
                <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span>Not this one?</span>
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
              <p>Looking for an older version Steam no longer sells? Paste its Steam App ID or store link.</p>
            </div>
          ) : null}

          {listedHint ? (
            <Hint>
              <p className="min-w-0 flex-1 basis-full">
                <span className="font-bold text-foreground">{listedHint.title}</span> <span className="text-muted-foreground">is already on kryo.to.</span>
              </p>
              <button type="button" className={linkCls} onClick={() => openGame(listedHint.slug)}>
                Open it
              </button>
              <button type="button" className={quietCls} onClick={() => setInCatalog(listedHint)}>
                Ask for an update
              </button>
            </Hint>
          ) : null}

          {closeHint && !listedHint ? (
            <Hint>
              <p className="min-w-0 flex-1 basis-full">
                <span className="text-muted-foreground">Did you mean</span> <span className="font-bold text-foreground">{closeHint.title}</span>
                <span className="text-muted-foreground">? It is already on kryo.to.</span>
              </p>
              <button type="button" className={linkCls} onClick={() => openGame(closeHint.slug)}>
                Open it
              </button>
              <button
                type="button"
                className={quietCls}
                onClick={() => {
                  setCloseHint(null)
                  setNotThis(true)
                }}
              >
                It's a different game
              </button>
            </Hint>
          ) : null}

          {declinedHint && declinedHint.standing ? (
            <div role="status" className="kryo-radius grid gap-1 border border-border p-3 text-xs">
              <p className="text-foreground">
                <span className="font-bold">{declinedHint.title}</span> <span className="text-muted-foreground">cannot be requested right now.</span>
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
                <span className="font-bold">{declinedHint.title}</span>{' '}
                <span className="text-muted-foreground">
                  was declined on {declinedHint.declinedAt.slice(0, 10)}
                  {declinedHint.reason ? ` (${(REJECT_REASON[declinedHint.reason] ?? declinedHint.reason).toLowerCase()})` : ''}.
                </span>
              </p>
              <p className="text-muted-foreground">
                {declinedHint.noRerequest ? 'Staff closed it for good, so it cannot be requested again.' : 'You can still ask, but you will be asked why it deserves another look.'}
              </p>
            </div>
          ) : null}

          {notOnSteam && !resolved && !byNameOk && !looking && !queryProblem ? (
            <div role="status" className="kryo-radius flex items-start gap-3 border border-warning/50 bg-warning/5 p-3">
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
              <div className="grid min-w-0 flex-1 gap-2">
                <p className="text-xs text-foreground [overflow-wrap:anywhere]">No Steam game found for “{notOnSteam}”.</p>
                <p className="text-xs text-muted-foreground">
                  Check the spelling or paste the game's Steam link. A request without a Steam page has no cover or details, so it is harder for us to find the right game.
                </p>
                <button type="button" onClick={() => setByNameOk(true)} className="justify-self-start text-left text-[10px] uppercase tracking-[0.2em] text-primary">
                  not on steam, request it by name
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
            {target ? 1 : 2} - Title
          </label>
          <input
            id="request-title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={140}
            // In update mode the title is the listing's: editing it would let the request drift from the game it points at.
            readOnly={Boolean(target)}
            placeholder="What are you asking for?"
            className={cn(inputCls, target && 'text-muted-foreground')}
          />
        </div>

        {target ? (
          <div className="grid gap-2">
            <label htmlFor="request-want" className={stepCls}>
              2 - Which build do you want <span className="ml-2 text-primary">required</span>
            </label>
            <Note>The version you are asking for - a build id, a patch name, a store version.</Note>
            <input
              id="request-want"
              value={wantVersion}
              onChange={(e) => setWantVersion(e.target.value)}
              maxLength={80}
              placeholder="1.6.1130, or b19472113, or 'the March patch'"
              autoCapitalize="off"
              autoCorrect="off"
              className={inputCls}
            />
          </div>
        ) : null}

        <div className="grid gap-2">
          <p className={stepCls}>
            {target ? '3 - What changed' : '3 - Info'} {target ? <span className="ml-2 text-primary">required</span> : <span className="ml-2 font-normal text-muted-foreground">optional</span>}
          </p>
          <Note>
            {target
              ? 'What the newer build changes, or how you know it exists. This is what makes the difference between a request and a wish.'
              : 'Anything that helps get the right build: the edition, a version, the DLC or language you need. Not a review.'}
          </Note>
          <RichField value={note} onChange={setNote} max={2000} rows={4} placeholder={target ? undefined : 'Deluxe Edition with all DLC, version 1.2'} label={target ? 'What changed' : 'Info'} />
          {target ? (
            <p className={cn('text-right text-[10px] tabular-nums', noteTooShort ? 'text-destructive' : 'text-muted-foreground')}>
              {noteUntouched ? 'add what changed after the first line' : `${note.trim().length}/${UPDATE_NOTE_MIN}`}
            </p>
          ) : null}
        </div>
      </section>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-border pt-6">
        <Button variant="primary" busy={saving} onClick={submit}>
          {target ? 'Ask for the update' : 'Request it'}
        </Button>
        {openLimit > 0 ? <Caption>Up to {openLimit} of yours waiting at once</Caption> : null}
      </div>

      <InCatalogSheet game={inCatalog} onClose={() => setInCatalog(null)} onUpdate={askForUpdate} onOpen={openGame} />
      <DeclinedSheet state={declined} busy={saving} onClose={() => setDeclined(null)} onSubmit={(declineId, explanation) => void send({ declineId, explanation })} />
      <Sheet open={byName} onClose={() => setByName(false)} title="This game is not identified">
        <Note className="px-1 pb-2">
          It is not linked to a Steam page, so the request has no cover or details and cannot be matched against other requests for the same game. Request it by name anyway?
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
            Request by name
          </Button>
          <Button onClick={() => setByName(false)}>Go back</Button>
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
  // Kept while the sheet closes, so its words do not blank first.
  const [shown, setShown] = useState(game)
  useEffect(() => {
    if (game) setShown(game)
  }, [game])
  if (!shown) return null
  return (
    <Sheet open={!!game} onClose={onClose} title="Already on Kryoto">
      <div className="grid gap-4 px-1">
        <Note>This one is in the library, so there is nothing to request - unless what you want is a newer build of it.</Note>
        <div className="flex gap-3">
          <Poster src={siteUrl(shown.cover)} title={shown.title} className="w-16 shrink-0" small />
          <div className="grid min-w-0 flex-1 content-start gap-2">
            <p className="text-sm font-bold leading-tight text-foreground [overflow-wrap:anywhere]">{shown.title}</p>
            <dl className="grid gap-1 text-[11px]">
              {shown.version ? <Row label="On the site" value={shown.version} /> : null}
              {shown.updatedAt ? <Row label="Last updated" value={new Date(shown.updatedAt).toLocaleDateString(undefined, { dateStyle: 'medium' })} /> : null}
              {shown.steamAppid ? <Row label="App ID" value={shown.steamAppid} /> : null}
            </dl>
          </div>
        </div>
        <p className="border-l-2 border-primary/50 pl-3 text-xs leading-relaxed text-muted-foreground">
          If the build here is out of date, ask for an update instead. It is the only way we find out which listings have gone stale, and you hear when the newer build is up.
        </p>
        <div className="grid gap-2">
          <Button variant="primary" onClick={() => onUpdate(shown)}>
            <RotateCcw className="size-3" />
            Request an update
          </Button>
          <Button
            onClick={() => {
              onClose()
              // Once the sheet's own history entry is gone (parts.tsx useBackCloses): that pop would close the page this opens.
              window.addEventListener('popstate', () => window.setTimeout(() => onOpen(shown.slug), 0), { once: true })
            }}
          >
            <LibraryIcon className="size-3" />
            Open the game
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
  if (!by?.username) return <span>staff</span>
  return (
    <ProfileLink username={by.username} className="text-foreground underline-offset-2 hover:underline">
      <TeamName username={by.username}>{by.name}</TeamName>
    </ProfileLink>
  )
}

/** The decision: reason, note, who and when, and whether it can come back. */
function Decision({ decline }: { decline: Decline }) {
  if (decline.standing) {
    return (
      <p className="flex items-start gap-1.5 border-l-2 border-border pl-3 text-xs text-foreground">
        <Ban className="mt-0.5 size-3 shrink-0 text-muted-foreground" aria-hidden />
        <span>
          This cannot be requested right now.{decline.noRerequestNote ? <> <RichText text={decline.noRerequestNote} /></> : null}
        </span>
      </p>
    )
  }
  const note = decline.note?.trim() || (decline.reason ? (REJECT_REASON_BLURB[decline.reason] ?? '') : '')
  return (
    <div className="grid gap-1 border-l-2 border-destructive/60 pl-3">
      <p className="text-[9px] uppercase tracking-[0.2em] text-destructive">
        declined · {decline.reason ? (REJECT_REASON[decline.reason] ?? decline.reason) : 'Declined'}
        {decline.timesDeclined > 1 ? ` · ${decline.timesDeclined} times` : ''}
      </p>
      {note ? (
        <p className="whitespace-pre-line break-words text-xs leading-relaxed text-muted-foreground">
          <RichText text={note} />
        </p>
      ) : null}
      <p className="text-[10px] text-muted-foreground">
        by <DecidedBy by={decline.decidedBy} /> on {decline.declinedAt.slice(0, 10)}
      </p>
      {decline.noRerequest ? (
        <p className="flex items-start gap-1.5 pt-1 text-[11px] text-foreground">
          <Ban className="mt-0.5 size-3 shrink-0 text-destructive" aria-hidden />
          <span>
            Closed for good: it cannot be requested again.{decline.noRerequestNote ? <> <RichText text={decline.noRerequestNote} /></> : null}
          </span>
        </p>
      ) : null}
    </div>
  )
}

function DeclinedGame({ decline }: { decline: Decline }) {
  return (
    <div className="flex items-center gap-3">
      {decline.cover ? <Poster src={siteUrl(decline.cover)} title={decline.title} className="w-12 shrink-0" small /> : null}
      <div className="grid min-w-0 flex-1 gap-0.5">
        <p className="truncate text-sm font-bold text-foreground">{decline.title}</p>
        <p className={quietCls}>
          declined {declineAge(decline.declinedAt)} ago
          {decline.rerequestCount > 0 ? ` · asked again ${decline.rerequestCount === 1 ? 'once' : `${decline.rerequestCount} times`}` : ''}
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
      <Sheet open={open} onClose={onClose} title={prompt.kind === 'blocked' ? 'This cannot be requested again' : prompt.kind === 'cooldown' ? 'Declined recently' : 'Enough for this week'}>
        <div className="grid gap-4 px-1">
          <Note>
            {prompt.kind === 'blocked'
              ? 'Staff closed this one for good.'
              : prompt.kind === 'cooldown'
                ? `It can be asked for again from ${prompt.until.slice(0, 10)}.`
                : `You can ask again for ${prompt.perWeek} declined ${prompt.perWeek === 1 ? 'request' : 'requests'} a week. Try again in a few days.`}
          </Note>
          <DeclinedGame decline={decline} />
          <Decision decline={decline} />
          <Button className="justify-self-start" onClick={onClose}>
            Back to your requests
          </Button>
        </div>
      </Sheet>
    )
  }

  const light = prompt.mode === 'light'
  const length = text.trim().length
  const short = length < prompt.minChars
  const counter = short ? `${length}/${prompt.minChars}` : 'enough to send'
  const choices = (sendLabel: string, onSend: () => void, disabled: boolean) => (
    <div className="flex flex-wrap gap-2">
      <Button onClick={onClose}>Don't request</Button>
      <Button variant="primary" busy={busy} disabled={disabled} onClick={onSend}>
        {sendLabel}
      </Button>
    </div>
  )
  const send = () => {
    if (!short && !busy) onSubmit(decline.id, text.trim())
  }

  if (light) {
    const reason = decline.reason ? (REJECT_REASON[decline.reason] ?? decline.reason).toLowerCase() : 'no reason given'
    return (
      <Sheet open={open} onClose={onClose} title="Is it different now?">
        <div className="grid gap-4 px-1">
          <Note>
            An update for this was declined {declineAge(decline.declinedAt)} ago because {reason}
            {decline.note ? (
              <>
                : <RichText text={decline.note} />
              </>
            ) : (
              '.'
            )}
          </Note>
          <FieldRow label="What changed?" counter={counter}>
            <RichField value={text} onChange={setText} max={500} rows={2} placeholder="A bigger patch is out, 1.4 adds the new chapter" label="What changed?" />
          </FieldRow>
          <p className="text-[10px] text-muted-foreground">
            Declined by <DecidedBy by={decline.decidedBy} /> on {decline.declinedAt.slice(0, 10)}.
          </p>
          {choices('yes, send it', send, short)}
        </div>
      </Sheet>
    )
  }

  return (
    <Sheet open={open} onClose={onClose} title="Declined before">
      <div className="grid gap-4 px-1">
        <Note>Staff looked at this game and said no. You can still ask again, but say why it deserves another look.</Note>
        <DeclinedGame decline={decline} />
        <Decision decline={decline} />
        {explaining ? (
          <FieldRow label="Why should it be looked at again?" counter={counter} hint="What has changed since, or what the decision missed. Staff see this next to their decision, so a real reason is what gets it reconsidered.">
            <RichField value={text} onChange={setText} max={4000} rows={6} label="Why should it be looked at again?" />
          </FieldRow>
        ) : null}
        {explaining ? choices('request anyway', send, short) : choices('request anyway', () => setExplaining(true), false)}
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
function asked(iso: string): string {
  const days = Math.floor((Date.now() - Date.parse(iso)) / 86_400_000)
  if (!Number.isFinite(days) || days < 1) return 'today'
  if (days < 60) return `${days} ${days === 1 ? 'day' : 'days'} ago`
  const months = Math.floor(days / 30)
  return `${months} ${months === 1 ? 'month' : 'months'} ago`
}

/**
 * Each of the account's requests with one plain status, the reason in plain
 * words when it waits for something, and what can be done with it: speed it up
 * (a priority or a trial), stop waiting, or open the game once it is here.
 */
function MyRequests({ token, requests, picked, onChange }: { token: string; requests: MyRequest[]; picked: string | null; onChange: () => void }) {
  const open = requests.filter((r) => !DONE.includes(r.state))
  const done = requests.filter((r) => DONE.includes(r.state))
  if (requests.length === 0) {
    return (
      <Block>
        <p className="text-sm font-bold text-foreground">Nothing asked for yet</p>
        <Note>Paste a Steam link above and we will tell you when it arrives.</Note>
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
      {open.length > 0 ? list(`Waiting (${open.length})`, open) : null}
      {done.length > 0 ? list(`Done (${done.length})`, done) : null}
    </div>
  )
}

function RequestRow({ token, request: r, picked, onChange }: { token: string; request: MyRequest; picked: boolean; onChange: () => void }) {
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
            <button type="button" onClick={openGame} className="text-left font-bold text-foreground underline-offset-2 hover:underline focus-visible:underline">
              {r.title}
            </button>
          ) : (
            <span className="font-bold text-foreground">{r.title}</span>
          )}
          {r.kind === 'update' ? <span className={cn(quietCls, 'ml-2')}>update</span> : null}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <span className={cn('kryo-pill inline-flex items-center border px-2 py-px text-[10px] font-bold uppercase tracking-wider', TONE[r.state])}>{r.stateLabel}</span>
          {r.priority ? (
            <Tag tone={r.state === 'delivered' ? undefined : 'primary'}>
              {r.priority.sameDay ? <Truck className="size-3" aria-hidden /> : <Zap className="size-3" aria-hidden />}
              {r.priority.sameDay ? 'Same-day' : r.priority.trial ? 'One-day' : 'Priority'}
            </Tag>
          ) : null}
          {r.ahead != null && r.state === 'waiting' ? <span className="text-xs text-foreground">{placeText(r.ahead)}</span> : null}
          <span className="text-[10px] text-muted-foreground">asked {asked(r.createdAt)}</span>
        </div>
        {r.reason ? <p className="text-xs text-muted-foreground">{r.reason}</p> : null}
        {r.staffNote ? (
          <p className="text-xs text-muted-foreground [overflow-wrap:anywhere]">
            <RichText text={r.staffNote} />
          </p>
        ) : null}
        {r.priority && live ? <p className="text-[10px] uppercase tracking-[0.2em] text-primary">{promiseLabel(r.priority.sameDay, r.priority.dueAt)}</p> : null}
        {live ? (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 pt-0.5">
            {priorityOpen ? (
              <Button size="sm" onClick={() => setSpeeding(true)}>
                <Rocket className="size-3" />
                Speed it up
              </Button>
            ) : null}
            {r.priority?.mine ? (
              <Button
                size="sm"
                variant="ghost"
                onClick={() =>
                  removePriority(token, r.slug)
                    .then(() => {
                      toast('No longer your priority.')
                      onChange()
                    })
                    .catch((e: unknown) => toast(fail(e)))
                }
              >
                <X className="size-3" />
                Take my priority off this
              </Button>
            ) : null}
            {r.canWithdraw ? (
              <Button size="sm" variant="ghost" onClick={() => setLeaving(true)}>
                Withdraw
              </Button>
            ) : null}
          </div>
        ) : r.state === 'delivered' && game ? (
          <Button size="sm" variant="primary" className="justify-self-start" onClick={openGame}>
            Open the game
            <ArrowRight className="size-3" />
          </Button>
        ) : null}
      </div>

      <Sheet open={leaving} onClose={() => setLeaving(false)} title={`Withdraw ${r.title}?`}>
        <Note className="px-1 pb-2">We stop waiting for it for you, and you will not hear when it arrives.</Note>
        <div className="flex flex-wrap gap-2 px-1">
          <Button
            variant="danger"
            onClick={() =>
              withdraw(token, r.slug)
                .then(() => {
                  setLeaving(false)
                  toast('Withdrawn.')
                  onChange()
                })
                .catch((e: unknown) => toast(fail(e)))
            }
          >
            Withdraw
          </Button>
          <Button onClick={() => setLeaving(false)}>Keep it</Button>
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
        toast(promise?.sameDay ? 'Same-day delivery. The truck is on its way.' : `${trial ? 'One-day delivery.' : 'Priority.'} ${promise?.reason ?? ''}`.trim())
      })
      .catch((e: unknown) => toast(fail(e)))
  return (
    <Sheet open={open} onClose={onClose} title={`Ways to speed up ${r.title}`}>
      <div className="grid gap-3 px-1">
        {sponsor ? (
          <div className="grid gap-1.5">
            <Button variant="primary" className="justify-self-start" onClick={() => go(false)}>
              <Zap className="size-3" />
              Make it my priority
            </Button>
            <Note>Sponsor perk: to the front of the queue, same-day when realistic. One request at a time.</Note>
          </div>
        ) : null}
        {left > 0 ? (
          <div className="grid gap-1.5">
            <Button variant={sponsor ? 'outline' : 'primary'} className="justify-self-start" onClick={() => go(true)}>
              <Truck className="size-3" />
              One-day delivery
            </Button>
            <Note>
              A trial: to the front of the queue, delivered within 24 hours. {left} left.
            </Note>
          </div>
        ) : null}
        <Status msg={error} />
        {!sponsor && left <= 0 && !error ? (
          <Note>{status ? 'Supporters can put a request at the front of the queue: one-day trials come with every rank, and Sponsors can skip the queue.' : 'Checking what you have…'}</Note>
        ) : null}
        <Button size="sm" variant="ghost" className="justify-self-start" onClick={() => void openExternal(`${API}/perks${sponsor ? '' : '#trials'}`)}>
          {sponsor ? 'your perks' : left > 0 ? 'your trials' : 'see the perks'}
          <ExternalLink className="size-3" aria-label="Opens kryo.to" />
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
const TAB_LABEL: Record<BoardTab, string> = { waiting: 'Waiting', working: 'Being worked on', held: 'On hold', delivered: 'Delivered' }
const EMPTY_TAB: Record<BoardTab, string> = {
  waiting: 'Nothing is waiting right now.',
  working: 'Nothing is being worked on right now.',
  held: 'Nothing is on hold.',
  delivered: 'Nothing was delivered in the last 30 days.',
}
const sortLabel = (sort: BoardSort, tab: BoardTab) =>
  sort === 'queue' ? 'Next up' : sort === 'longest' ? 'Longest waiting' : sort === 'most' ? 'Most waiting' : tab === 'delivered' ? 'Most recent' : 'Newest'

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
        Requested games
      </h2>
      <Note>Every game people asked for, in the order we pick them up. Nobody is named here.</Note>
      <Strip>
        {BOARD_TABS.map((t) => (
          <Chip key={t} active={tab === t} onClick={() => pickTab(t)}>
            {TAB_LABEL[t]}
            {data ? <span className="ml-1.5 tabular-nums opacity-70">{data.counts[t].toLocaleString('en')}</span> : null}
          </Chip>
        ))}
      </Strip>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search by title"
          aria-label="Search requested games"
          enterKeyHint="search"
          autoCapitalize="off"
          autoCorrect="off"
          className={cn(inputCls, 'h-10 pl-9 pr-11')}
        />
        {q ? (
          <button type="button" aria-label="Clear search" onClick={() => setQ('')} className="absolute right-0 top-1/2 grid size-11 -translate-y-1/2 place-items-center text-muted-foreground">
            <X className="size-3.5" aria-hidden />
          </button>
        ) : null}
      </div>
      {SORTS[tab].length > 1 ? (
        <Strip>
          {SORTS[tab].map((s) => (
            <Chip key={s} active={sort === s} onClick={() => void load({ tab, sort: s, q: typed, page: 1 })}>
              {sortLabel(s, tab)}
            </Chip>
          ))}
        </Strip>
      ) : null}
      {error ? <Notice title="Could not load the list" body={error} retry={() => void load({ tab, sort, q: typed, page: 1 })} /> : null}
      {!data && !error ? <Busy /> : null}
      {data ? (
        <>
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground" aria-live="polite">
            {loading ? <Cells className="size-3" /> : null}
            Showing {data.requests.length.toLocaleString('en')} of {data.total.toLocaleString('en')}
          </p>
          {data.requests.length === 0 && !loading ? (
            <Notice
              icon={<Search />}
              title={typed ? `No requested game matches "${typed}".` : EMPTY_TAB[tab]}
              body={typed ? 'Not on the list yet? Ask for it above.' : 'Ask for a game above and it shows up here.'}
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
              Show {Math.min(24, left)} more
            </Button>
          ) : null}
        </>
      ) : null}
    </section>
  )
}

/** One game on the public list: never who asked or waits, only how many. */
function BoardEntry({ entry, token, onChange }: { entry: PublicRequest; token: string | null; onChange?: () => void }) {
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
      toast("Added. We'll tell you when it arrives.")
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
      toast('You are no longer waiting for it.')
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
            <button type="button" onClick={() => push({ kind: 'game', slug: game })} className="text-left font-bold text-foreground underline-offset-2 hover:underline focus-visible:underline">
              {entry.title}
            </button>
          ) : (
            <span className="font-bold text-foreground">{entry.title}</span>
          )}
          {entry.year ? <span className="ml-2 text-xs tabular-nums text-muted-foreground">{entry.year}</span> : null}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <span className={cn('kryo-pill inline-flex items-center border px-2 py-px text-[10px] font-bold uppercase tracking-wider', TONE[entry.state])}>{entry.stateLabel}</span>
          {entry.ahead != null ? <span className="text-xs text-foreground">{placeText(entry.ahead)}</span> : null}
        </div>
        {entry.reason ? <p className="text-xs text-muted-foreground">{entry.reason}</p> : null}
        <p className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
          <span className="tabular-nums">{waiting.toLocaleString('en')} waiting</span>
          <span>{entry.deliveredAt ? `delivered ${asked(entry.deliveredAt)}` : `asked ${asked(entry.askedAt)}`}</span>
        </p>
        {!open ? (
          game ? (
            <Button size="sm" variant="ghost" className="justify-self-start" onClick={() => push({ kind: 'game', slug: game })}>
              Open the game
              <ArrowRight className="size-3" />
            </Button>
          ) : null
        ) : youWait ? (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="inline-flex items-center gap-1.5 text-xs text-foreground">
              <Check className="size-3.5 text-success" aria-hidden />
              You are waiting for it
            </span>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => void leave()}>
              {busy ? <Cells className="size-3" /> : null}
              Stop waiting
            </Button>
          </div>
        ) : (
          <Button size="sm" className="justify-self-start" disabled={busy} onClick={() => void join()}>
            {busy ? <Cells className="size-3" /> : <Bell className="size-3" aria-hidden />}
            I want this too
          </Button>
        )}
      </div>
    </li>
  )
}
