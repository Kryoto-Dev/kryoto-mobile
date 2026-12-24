import { API } from '@/mobile/auth'
import { intlLocale, type Translator } from '@/i18n/core'
import { dateLocale } from '@/mobile/format'
import { ApiError, request } from '@/mobile/net'

/**
 * Game requests, as kryo.to's /requests has them: ask for a game by its Steam
 * page or its name, see your own with one plain status each and how close
 * they are, and the public list of requested games. kryo.to decides
 * everything (limits, duplicates, declines, what a link is); the app sends
 * what was typed and shows its answers. The public list is games only: kryo.to
 * never sends who asked or who waits (lib/request-board-view.ts), only a bare
 * number of people waiting.
 */

/** The one status a player sees (kryo.to lib/request-states.ts). */
export type RequestState = 'waiting' | 'working' | 'release' | 'files' | 'blocked' | 'delivered' | 'declined'
export type RequestKind = 'new' | 'update' | 'reupload'

/** One of the account's requests (kryo.to lib/request-queue.ts `MyRequest`). */
export type MyRequest = {
  id: string
  slug: string
  title: string
  cover: string | null
  kind: RequestKind
  /** The stored status: a priority needs a live one. */
  status: string
  state: RequestState
  /** kryo.to's own words for the state: "Being worked on". */
  stateLabel: string
  /** The line under the state, in plain words. */
  reason: string | null
  /** What staff wrote, when it is the reason. Rich text. */
  staffNote: string | null
  /** The game to open: delivered, or the listing an update is about. */
  gameSlug: string | null
  canWithdraw: boolean
  createdAt: string
  priority: { mine: boolean; trial: boolean; dueAt: string | null; sameDay: boolean } | null
  /** Waiting ones: how many waiting requests are ahead in the real queue (kryo.to lib/request-place.ts); null otherwise, absent from an older kryo.to. */
  ahead?: number | null
}

/** A listing on kryo.to (lib/catalog.ts `CatalogMatch`). */
export type Listing = { slug: string; title: string; cover: string; version: string | null; steamAppid: string | null; updatedAt: string | null }

/** The update form's opening values (kryo.to lib/requests.ts `UpdatePrefill`). */
export type UpdatePrefill = { wantVersion: string; note: string; evidence: boolean; notice: string | null }

export type Mine = { requests: MyRequest[]; openLimit: number; update: { target: Listing; prefill: UpdatePrefill } | null }

/** Your requests, how many may wait at once, and (with `update`) the listing an update request is about. */
export async function myRequests(token: string, update?: string | null): Promise<Mine> {
  const { json } = await request<Partial<Mine>>(`${API}/api/requests/mine${update ? `?update=${encodeURIComponent(update)}` : ''}`, { token })
  return { requests: json.requests ?? [], openLimit: json.openLimit ?? 0, update: json.update ?? null }
}

export type SteamGame = { steamAppid: number; title: string; cover: string | null; year: number | null; notSold?: boolean }
export type CloseGame = { slug: string; title: string }

/** An earlier decline of a game (kryo.to lib/request-declines.ts `DeclineSummary`), as far as it is shown. */
export type Decline = {
  id: string
  title: string
  cover: string | null
  reason: string | null
  note: string | null
  declinedAt: string
  /** kryo.to has masked it already: null when the decider keeps their identity private. */
  decidedBy: { name: string; username: string | null } | null
  noRerequest: boolean
  noRerequestNote: string | null
  timesDeclined: number
  rerequestCount: number
  /** Closed by staff before anyone asked. */
  standing?: boolean
}

/** What the declined dialog must ask (kryo.to lib/request-declines.ts `RerequestPrompt`). */
export type RerequestPrompt =
  | { kind: 'blocked' }
  | { kind: 'cooldown'; until: string }
  | { kind: 'limit'; perWeek: number }
  | { kind: 'ask' | 'too_short'; mode: 'full' | 'light'; minChars: number }

export type Lookup = {
  game?: SteamGame | null
  /** We already have this game. */
  listed?: Listing | null
  /** A listed game the title looks like a misspelling of. */
  close?: CloseGame | null
  /** The same title under another Steam AppID: another edition, still requestable. */
  other?: CloseGame | null
  declined?: Decline | null
  /** Other Steam games a name search could have meant. */
  others?: { steamAppid: number; title: string }[]
}

/** What kryo.to makes of a Steam link, an app id or a name. A link that is not a Steam game's is refused in its words. */
export async function lookup(token: string, q: string): Promise<Lookup> {
  return (await request<Lookup>(`${API}/api/requests/lookup?q=${encodeURIComponent(q)}`, { token })).json
}

export type NewRequest = {
  title: string
  note: string
  kind: 'new' | 'update'
  targetSlug: string | null
  wantVersion: string | null
  steamAppid: number | null
  cover: string | null
  year: number | null
  rerequest: { declineId: string; explanation: string } | null
  notThis: boolean
}

/** kryo.to's answer to a request: made (or joined), or turned around with somewhere to go. */
export type Opened = {
  request?: { slug: string; title: string }
  joined?: boolean
  alreadyWaiting?: boolean
  reason?: string
  error?: string
  game?: Listing | null
  close?: CloseGame
  decline?: Decline
  prompt?: RerequestPrompt | null
}

/**
 * Ask for the game. Resolves kryo.to's answer for a request made and for a
 * 409 (already here, a close match, declined before, at the limit): those have
 * somewhere to go. Anything else throws its sentence.
 */
export async function openRequest(token: string, body: NewRequest): Promise<{ status: number; answer: Opened }> {
  try {
    const { status, json } = await request<Opened>(`${API}/api/requests`, { method: 'POST', token, body })
    return { status, answer: json }
  } catch (e) {
    if (e instanceof ApiError && e.status === 409 && e.data && typeof e.data === 'object') return { status: 409, answer: e.data as Opened }
    throw e
  }
}

/** The public list's tabs and orders (kryo.to lib/request-board-view.ts). */
export const BOARD_TABS = ['waiting', 'working', 'held', 'delivered'] as const
export type BoardTab = (typeof BOARD_TABS)[number]
export type BoardSort = 'queue' | 'longest' | 'most' | 'newest'

/** One requested game on the public list: a game, never a person. */
export type PublicRequest = {
  slug: string
  title: string
  /** Null when there is none, and always for an adult game (kryo.to never sends that art). */
  cover: string | null
  year: number | null
  kind: RequestKind
  state: RequestState
  stateLabel: string
  reason: string | null
  askedAt: string
  deliveredAt: string | null
  gameSlug: string | null
  /** How many people wait for it, a bare number. */
  waiting: number
  /** Waiting ones: how many are ahead of it in the real queue. */
  ahead: number | null
  /** The reader waits for it too; null for a guest. */
  youWait: boolean | null
}

export type Board = {
  requests: PublicRequest[]
  total: number
  page: number
  totalPages: number
  tab: BoardTab
  sort: BoardSort
  counts: Record<BoardTab, number>
}

/** A page of the public list; with a token, `youWait` says whether this account waits too. */
export async function board(token: string | null, opts: { tab: BoardTab; sort: BoardSort; q: string; page: number }): Promise<Board> {
  const params = new URLSearchParams({ tab: opts.tab, sort: opts.sort, page: String(opts.page), perPage: '24' })
  if (opts.q) params.set('q', opts.q)
  return (await request<Board>(`${API}/api/requests/board?${params}`, { token: token ?? undefined })).json
}

/** "I want this too": wait for a requested game as if it was asked for. `already` when this account waited already. */
export async function waitToo(token: string, slug: string): Promise<{ already: boolean }> {
  const { json } = await request<{ already?: boolean }>(`${API}/api/requests/${encodeURIComponent(slug)}/wait`, { method: 'POST', token })
  return { already: !!json.already }
}

/**
 * Where a request stands, in kryo.to's words (lib/request-place.ts
 * `placeBand`): next up, an exact count up to ten ahead, else about that many
 * to the nearest ten, never rounded down to zero.
 */
export function placeText(t: Translator['t'], ahead: number): string {
  if (ahead <= 0) return t('mobile.requests.board.nextUp')
  if (ahead <= 10) return t('mobile.requests.board.ahead', { count: ahead })
  return t('mobile.requests.board.aboutAhead', { count: Math.max(10, Math.round(ahead / 10) * 10) })
}

/** Stop waiting for a request. */
export async function withdraw(token: string, slug: string) {
  await request(`${API}/api/requests/${encodeURIComponent(slug)}/withdraw`, { method: 'POST', token })
}

/** One-day delivery trials (kryo.to lib/delivery-trials.ts `TrialStatus`). */
export type Trials = { allowance: number; used: number; nextBackAt: string | null; live: boolean }

export async function trials(token: string): Promise<Trials> {
  return (await request<Trials>(`${API}/api/perks/trials`, { token })).json
}

/** Put a request ahead of the queue: the Sponsor perk, or (`trial`) a one-day delivery trial. */
export async function prioritize(token: string, slug: string, trial: boolean): Promise<{ sameDay: boolean; reason: string | null } | null> {
  const { json } = await request<{ promise?: { sameDay: boolean; reason: string | null } | null }>(`${API}/api/requests/${encodeURIComponent(slug)}/priority`, {
    method: 'POST',
    token,
    body: trial ? { trial: true } : {},
  })
  return json.promise ?? null
}

export async function removePriority(token: string, slug: string) {
  await request(`${API}/api/requests/${encodeURIComponent(slug)}/priority`, { method: 'DELETE', token })
}

/** A request the account did not open but may know about (an old link, a coming-soon page): the game and where it stands. */
export type Known = { slug: string; title: string; state: RequestState; stateLabel: string; reason: string | null; waiting: boolean }

export async function knownRequest(token: string, slug: string): Promise<Known | null> {
  const { json } = await request<{ request?: Known | null }>(`${API}/api/requests/known?slug=${encodeURIComponent(slug)}`, { token })
  return json.request ?? null
}

/** A Steam link or a bare app id: pasted on purpose, so it is answered at once and in full. */
export function isSteamRef(q: string): boolean {
  return /^\d{3,8}$/.test(q.trim()) || /(?:steampowered\.com|steamcommunity\.com|steamdb\.info|s\.team)\/|^steam:\/\//i.test(q.trim())
}

/** Does the text carry a link at all? Only to ask kryo.to about it at once: kryo.to says what the link is. */
export function hasLink(q: string): boolean {
  return /\bhttps?:\/\/\S|\bsteam:\/\/\S|\bwww\.[a-z0-9-]+\.[a-z]{2,}/i.test(q)
}

/** "Priority · by Tue 18:00 UTC" (kryo.to lib/request-priority.ts `promiseLabel`). */
export function promiseLabel({ t, language }: Pick<Translator, 't' | 'language'>, sameDay: boolean, dueAt: string | null, now = new Date()): string {
  const name = t(sameDay ? 'mobile.requests.sameDayDelivery' : 'mobile.requests.badgePriority')
  const due = dueAt ? new Date(dueAt) : null
  if (!due || Number.isNaN(due.getTime())) return name
  const hh = String(due.getUTCHours()).padStart(2, '0')
  const when = sameDay
    ? t('mobile.requests.todayBy', { time: `${hh}:${String(due.getUTCMinutes()).padStart(2, '0')} UTC` })
    : t('mobile.requests.byDay', { day: due.toLocaleDateString(dateLocale(language, 'en-GB'), { weekday: 'short', timeZone: 'UTC' }), time: `${hh}:00 UTC` })
  return `${name} · ${due.getTime() < now.getTime() ? t('mobile.requests.runningLate') : when}`
}

/** "3 days ago", "2 months ago": when a decline was (kryo.to lib/request-declines.ts `declineAge`). */
export function declineAge({ t, language }: Pick<Translator, 't' | 'language'>, iso: string, now = Date.now()): string {
  const ms = now - Date.parse(iso)
  if (!Number.isFinite(ms) || ms < 60_000) return t('library.ago.now')
  const ago = (n: number, unit: Intl.RelativeTimeFormatUnit) => new Intl.RelativeTimeFormat(intlLocale(language)).format(-n, unit)
  const minutes = Math.floor(ms / 60_000)
  if (minutes < 60) return ago(minutes, 'minute')
  const hours = Math.floor(minutes / 60)
  if (hours < 48) return ago(hours, 'hour')
  const days = Math.floor(hours / 24)
  if (days < 60) return ago(days, 'day')
  const months = Math.floor(days / 30)
  return months < 24 ? ago(months, 'month') : ago(Math.floor(days / 365), 'year')
}

type Words = Pick<Translator, 't' | 'has'>

/** Why staff declined, in a few words (kryo.to messages `requests.rejectReason.*`); a reason newer than the app keeps its own name. */
export function rejectReason({ t, has }: Words, reason: string): string {
  const key = `mobile.requests.rejectReason.${reason}`
  return has(key) ? t(key) : reason
}

/** A label put inside a sentence starts small, except in German, where nouns keep their capital. */
export function midSentence({ language }: Pick<Translator, 'language'>, label: string): string {
  return language === 'de' ? label : label.toLocaleLowerCase(intlLocale(language))
}

/** kryo.to's own English for each state (lib/request-states.ts `STATE_LABEL`). */
const STATE_LABEL: Record<RequestState, string> = {
  waiting: 'Waiting',
  working: 'Being worked on',
  release: 'Waiting for release',
  files: 'Waiting for files',
  blocked: "Can't be done yet",
  delivered: 'Delivered',
  declined: 'Declined',
}

/** A request's one status in the app's language; a label kryo.to worded another way stays as it came (its components/requests/words.ts). */
export function stateWord({ t }: Pick<Translator, 't'>, state: RequestState, label: string): string {
  if (label === 'On our list') return t('mobile.requests.state.onOurList')
  return label === STATE_LABEL[state] ? t(`mobile.requests.state.${state}`) : label
}

/** Why, as the person who asked is told it (kryo.to messages `requests.rejectBlurb.*`). */
export function rejectBlurb({ t, has }: Words, reason: string): string {
  const key = `mobile.requests.rejectBlurb.${reason}`
  return has(key) ? t(key) : ''
}

/** Minimum length of the note on an update request (kryo.to lib/requests.ts UPDATE_NOTE_MIN; the server holds it too). */
export const UPDATE_NOTE_MIN = 15
