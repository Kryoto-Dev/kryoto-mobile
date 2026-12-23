import { useCallback, useEffect, useState } from 'react'
import { Flag, MessageSquare, UserPlus, Users } from '@/ui/pixel-icons'
import { Button, Caption, Check, Dropdown, Segmented } from '@/ui'
import { RichText } from '@/rich/RichText'
import { RichTextarea } from '@/rich/RichEditor'
import { agoText, hoursText, sinceText } from '@/lib/players-text'
import { REPORT_REASONS, type ReportReason } from '@/friends/ReportDialog'
import { API } from '@/mobile/auth'
import { MOBILE_CHAT_WITH, useApp } from '@/mobile/context'
import { Avatar, ProfileLink, TeamName } from '@/mobile/identity'
import { request } from '@/mobile/net'
import { Block, Note, Sheet } from '@/mobile/parts'

/**
 * Playing now, Played and Find players on a game's page (suggestion #133),
 * the same three lists as kryo.to's game page and Kryoto Desktop's
 * (library/PlayersHere.tsx), from `/api/games/<slug>/players`, which names only
 * the people kryo.to may name to this reader. A guest gets the counts. Nothing
 * shows while the feature is off for the account (kryo.to answers 404).
 */
type Player = {
  username: string
  displayName: string | null
  avatarUrl: string | null
  friend: boolean
  since?: string | null
  lastPlayedAt?: string | null
  hours?: number | null
  canMessage: boolean
  canAddFriend: boolean
}
type LookingPost = {
  id: string
  game: { slug: string; title: string; cover: string | null }
  person: { username: string; displayName: string | null; avatarUrl: string | null }
  note: string | null
  fluxer: string | null
  createdAt: string
  expiresAt: string
  mine: boolean
}
type Data = {
  online: boolean
  signedIn: boolean
  counts: { playingNow: number; players: number }
  playingNow: { people: Player[]; more: number } | null
  played: { people: Player[]; next: string | null } | null
  posts: LookingPost[]
  postCount: number
  mine: { post: LookingPost | null; canPost: boolean; why: string | null } | null
}

/** kryo.to's words before a post goes up (lib/looking.ts `LOOKING_CONSENT`). */
const LOOKING_CONSENT = 'This posts your name and this game on kryo.to and in #looking-to-play on our Fluxer.'
const NOTE_MAX = 140

const playersUrl = (slug: string, cursor?: string) =>
  `${API}/api/games/${encodeURIComponent(slug)}/players${cursor ? `?list=played&cursor=${encodeURIComponent(cursor)}` : ''}`

export function Players({ slug }: { slug: string }) {
  const { token, me, toast, fail } = useApp()
  const on = !token || !!me?.features?.looking_to_play
  const [data, setData] = useState<Data | null>(null)
  const [now, setNow] = useState(0)
  const [composing, setComposing] = useState(false)
  const [note, setNote] = useState('')
  const [showFluxer, setShowFluxer] = useState(false)
  const [busy, setBusy] = useState(false)
  const [reporting, setReporting] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (!on) return setData(null)
    const got = await request<Data>(playersUrl(slug), { token }).catch(() => null)
    if (!got || !got.json || typeof got.json !== 'object' || !('counts' in got.json)) return setData(null)
    setData(got.json)
    setNow(Date.now())
  }, [slug, token, on])
  useEffect(() => {
    setData(null)
    setComposing(false)
    void load()
  }, [load])

  async function act(run: () => Promise<unknown>, done: string | ((answer: Record<string, unknown>) => string)) {
    setBusy(true)
    try {
      const answer = ((await run()) as { json?: Record<string, unknown> } | undefined)?.json ?? {}
      toast(typeof done === 'string' ? done : done(answer))
      await load()
      return true
    } catch (e) {
      toast(fail(e))
      return false
    } finally {
      setBusy(false)
    }
  }

  const message = (username: string) => window.dispatchEvent(new CustomEvent(MOBILE_CHAT_WITH, { detail: username }))
  const addFriend = (p: Player) =>
    void act(
      () => request(`${API}/api/friends/requests`, { method: 'POST', token, body: { username: p.username } }),
      (r) => (r.status === 'friends' ? `You and ${p.displayName || p.username} are friends now.` : 'Friend request sent.'),
    )
  const post = async () => {
    const ok = await act(
      () => request(`${API}/api/games/${encodeURIComponent(slug)}/looking`, { method: 'POST', token, body: { note: note.trim() || undefined, showFluxer } }),
      'Your post is up for two hours.',
    )
    if (ok) {
      setComposing(false)
      setNote('')
    }
  }
  const withdraw = () => void act(() => request(`${API}/api/games/${encodeURIComponent(slug)}/looking`, { method: 'DELETE', token }), 'Taken down.')
  async function morePlayed() {
    const next = data?.played?.next
    if (!next) return
    const page = await request<{ played?: Data['played'] }>(playersUrl(slug, next), { token }).catch((e: unknown) => {
      toast(fail(e))
      return null
    })
    const more = page?.json.played
    if (more) setData((d) => (d && d.played ? { ...d, played: { people: [...d.played.people, ...more.people], next: more.next } } : d))
  }

  if (!data) return null
  const { counts } = data

  if (!data.signedIn) {
    if (!counts.playingNow && !counts.players && !data.postCount) return null
    return (
      <Block>
        <Note className="flex items-center gap-2">
          <Users className="size-3.5" aria-hidden />
          {data.online ? `${counts.playingNow} playing now · ` : ''}
          {counts.players.toLocaleString('en')} {counts.players === 1 ? 'player' : 'players'}
          {data.online && data.postCount ? ` · ${data.postCount} looking to play` : ''}. Sign in to see who.
        </Note>
      </Block>
    )
  }

  const nameOf = (p: { username: string; displayName: string | null }) => p.displayName || p.username
  const row = (p: Player, detail: string) => (
    <li key={p.username} className="flex items-center gap-2 py-2">
      {/* Name and picture are one link to the profile; the buttons sit beside it. */}
      <ProfileLink username={p.username} className="flex min-w-0 flex-1 items-center gap-2">
        <Avatar src={p.avatarUrl} name={nameOf(p)} className="size-8 text-xs" />
        <span className="grid min-w-0">
          <span className="truncate text-sm font-bold text-foreground">
            <TeamName username={p.username}>{nameOf(p)}</TeamName>
            {p.friend ? <span className="ml-2 text-[10px] font-normal uppercase tracking-wider text-primary">friend</span> : null}
          </span>
          {detail ? <span className="truncate text-[11px] text-muted-foreground">{detail}</span> : null}
        </span>
      </ProfileLink>
      {p.canMessage ? (
        <Button size="sm" variant="ghost" aria-label={`Message ${nameOf(p)}`} onClick={() => message(p.username)}>
          <MessageSquare className="size-4" aria-hidden />
        </Button>
      ) : null}
      {p.canAddFriend ? (
        <Button size="sm" variant="ghost" disabled={busy} aria-label={`Add ${nameOf(p)} as a friend`} onClick={() => addFriend(p)}>
          <UserPlus className="size-4" aria-hidden />
        </Button>
      ) : null}
    </li>
  )
  const mine = data.mine

  return (
    <Block title="Players">
      {data.online && data.playingNow ? (
        <div>
          <Caption>Playing now · {counts.playingNow}</Caption>
          {data.playingNow.people.length ? (
            <ul className="divide-y divide-border">{data.playingNow.people.map((p) => row(p, p.since && now ? `for ${sinceText(p.since, now)}` : ''))}</ul>
          ) : (
            <Note>{counts.playingNow ? 'Nobody you can see is playing right now.' : 'Nobody is playing right now.'}</Note>
          )}
          {data.playingNow.more ? <Note>and {data.playingNow.more} more</Note> : null}
        </div>
      ) : null}

      {data.online ? (
        <div className="grid gap-2">
          <Caption>Looking to play</Caption>
          {data.posts.length ? (
            <ul className="divide-y divide-border">
              {data.posts.map((lp) => (
                <li key={lp.id} className="grid gap-1 py-2">
                  <span className="flex items-center gap-2">
                    <ProfileLink username={lp.person.username} className="flex min-w-0 flex-1 items-center gap-2">
                      <Avatar src={lp.person.avatarUrl} name={nameOf(lp.person)} className="size-8 text-xs" />
                      <span className="truncate text-sm font-bold text-foreground">
                        <TeamName username={lp.person.username}>{nameOf(lp.person)}</TeamName>
                      </span>
                    </ProfileLink>
                    <span className="text-[11px] text-muted-foreground">{now ? agoText(lp.createdAt, now) : ''}</span>
                    {lp.mine ? null : (
                      <>
                        <Button size="sm" variant="ghost" aria-label="Message on Kryoto" onClick={() => message(lp.person.username)}>
                          <MessageSquare className="size-4" aria-hidden />
                        </Button>
                        <Button size="sm" variant="ghost" aria-label="Report this post" onClick={() => setReporting(lp.id)}>
                          <Flag className="size-4" aria-hidden />
                        </Button>
                      </>
                    )}
                  </span>
                  {lp.note ? <RichText text={lp.note} className="block break-words text-sm text-foreground" /> : null}
                  {lp.fluxer ? <Note>Fluxer: {lp.fluxer}</Note> : null}
                </li>
              ))}
            </ul>
          ) : (
            <Note>Nobody is looking for players right now.</Note>
          )}
          {mine?.post && mine.post.game.slug === slug ? (
            <div className="flex flex-wrap items-center gap-2">
              <Note>Your post is up until {new Date(mine.post.expiresAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.</Note>
              <Button size="sm" variant="ghost" disabled={busy} onClick={withdraw}>
                Take it down
              </Button>
            </div>
          ) : composing ? (
            <div className="kryo-radius grid gap-2 border border-border p-3">
              <Caption>Note (optional)</Caption>
              <RichTextarea value={note} onValueChange={setNote} maxLength={NOTE_MAX} rows={2} placeholder="Need two more for a run tonight" aria-label="Note" className="kryo-radius block w-full resize-none border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-foreground" />
              <Check checked={showFluxer} onChange={setShowFluxer} label="Show my Fluxer name, when my Fluxer is linked to kryo.to" />
              <Note>{LOOKING_CONSENT} It comes down by itself after two hours.</Note>
              <div className="flex gap-2">
                <Button variant="primary" busy={busy} onClick={() => void post()}>
                  Post it
                </Button>
                <Button variant="ghost" onClick={() => setComposing(false)}>
                  Cancel
                </Button>
              </div>
            </div>
          ) : mine?.canPost ? (
            <div className="grid gap-1">
              <Button variant="primary" className="w-fit" onClick={() => setComposing(true)}>
                <Users className="size-4" aria-hidden /> Find players
              </Button>
              {mine.post ? <Note>This takes down your post on {mine.post.game.title}.</Note> : null}
            </div>
          ) : mine?.why ? (
            <Note>{mine.why}</Note>
          ) : null}
        </div>
      ) : null}

      {data.played?.people.length ? (
        <div>
          <Caption>Played · {counts.players.toLocaleString('en')}</Caption>
          <ul className="divide-y divide-border">
            {data.played.people.map((p) => row(p, `${p.hours != null ? hoursText(p.hours) : ''}${p.lastPlayedAt && now ? `, ${agoText(p.lastPlayedAt, now)}` : ''}`))}
          </ul>
          {data.played.next ? (
            <Button size="sm" variant="ghost" className="mt-1" onClick={() => void morePlayed()}>
              Show more
            </Button>
          ) : null}
        </div>
      ) : null}

      <Note>Who shows here is up to each player: Settings, Friends, Show me to others playing the same game.</Note>
      <ReportPost id={reporting} onClose={() => setReporting(null)} />
    </Block>
  )
}

/** Reporting a Find players post: it becomes a support ticket, like a comment report. */
function ReportPost({ id, onClose }: { id: string | null; onClose: () => void }) {
  const { token, toast, fail } = useApp()
  const [reason, setReason] = useState<ReportReason>('spam')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const send = async () => {
    if (!id) return
    setBusy(true)
    try {
      await request(`${API}/api/looking/${encodeURIComponent(id)}/report`, { method: 'POST', token, body: { reason, note: note.trim() || undefined } })
      toast('Report sent. Staff will look at it.')
      setNote('')
      onClose()
    } catch (e) {
      toast(fail(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Sheet open={!!id} onClose={onClose} title="Report this post">
      <div className="grid gap-3 px-1 pb-2">
        <Note>It goes to Kryoto staff as a support ticket. Whoever posted it is not told.</Note>
        <Dropdown value={reason} onChange={setReason} options={[...REPORT_REASONS]} label="Reason" />
        <RichTextarea value={note} onValueChange={setNote} maxLength={500} rows={2} placeholder="Anything staff should know (optional)" aria-label="Note for staff" className="kryo-radius block w-full resize-none border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-foreground" />
        <Button variant="danger" busy={busy} onClick={() => void send()}>
          Send report
        </Button>
      </div>
    </Sheet>
  )
}

type SameGameTo = 'everyone' | 'friends' | 'nobody'
const SAME_GAME: { value: SameGameTo; label: string }[] = [
  { value: 'everyone', label: 'Everyone' },
  { value: 'friends', label: 'Friends' },
  { value: 'nobody', label: 'Nobody' },
]

/** "Show me to others playing the same game": kryo.to's `sameGameTo` (/api/privacy/social), in Settings > Friends. */
export function SameGameSetting() {
  const { token, me, toast, fail } = useApp()
  const [value, setValue] = useState<SameGameTo | null>(null)
  const on = !!token && !!me?.features?.looking_to_play
  useEffect(() => {
    if (!on) return
    let live = true
    request<{ privacy?: { sameGameTo?: string } }>(`${API}/api/privacy/social`, { token })
      .then((r) => {
        const v = r.json.privacy?.sameGameTo
        if (live) setValue(SAME_GAME.some((o) => o.value === v) ? (v as SameGameTo) : 'everyone')
      })
      .catch(() => {})
    return () => {
      live = false
    }
  }, [on, token])
  if (!on || !value) return null
  const pick = async (next: SameGameTo) => {
    const before = value
    setValue(next)
    try {
      await request(`${API}/api/privacy/social`, { method: 'PUT', token, body: { sameGameTo: next } })
    } catch (e) {
      setValue(before)
      toast(fail(e))
    }
  }
  return (
    <Block>
      <Caption>Show me to others playing the same game</Caption>
      <Segmented label="Show me to others playing the same game" value={value} options={SAME_GAME} onChange={(v) => void pick(v)} />
      <Note>Who sees you in Playing now and Played on a game's page. Anonymous and private profiles never show, nor games you hid.</Note>
    </Block>
  )
}
