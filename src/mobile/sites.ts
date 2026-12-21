import { useEffect, useSyncExternalStore } from 'react'
import { acct } from '@/mobile/account/api'
import { openExternal } from '@/mobile/auth'
import { isTauri } from '@/lib/bridge'
import { mobileAction } from '@/mobile/platform'

/**
 * Pinned sites and the chat provider on the phone: the same list and choice
 * as Kryoto Desktop, kept on the account (kryo.to `/api/account/ui-preferences`,
 * accounts/0135) and in this phone's storage for a start with no connection.
 * A site opens in the phone browser's Custom Tab over Kryoto
 * (MobilePlugin.openSite): the browser's own sign-ins, nothing of Kryoto's.
 */

export type PinnedSite = { id: string; url: string; title: string }
export type ChatProvider = 'kryoto' | 'fluxer'
type State = { pinned: PinnedSite[]; chatProvider: ChatProvider }

export const FLUXER_APP = 'https://web.fluxer.app/'
export const MAX_PINNED = 24
/** The same suggestions as Desktop (src/lib/sites.ts), without what only fits a PC. */
export const SUGGESTED: readonly { url: string; title: string }[] = [
  { url: FLUXER_APP, title: 'Fluxer' },
  { url: 'https://chat.kryo.to/', title: 'Kryoto chat' },
  { url: 'https://www.youtube.com/', title: 'YouTube' },
  { url: 'https://www.twitch.tv/', title: 'Twitch' },
  { url: 'https://www.pcgamingwiki.com/', title: 'PCGamingWiki' },
  { url: 'https://www.reddit.com/r/kryoto/', title: 'r/kryoto' },
]

const KEY = 'kryo.sites'
const read = (): State => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<State> | null
    return { pinned: Array.isArray(v?.pinned) ? v.pinned : [], chatProvider: v?.chatProvider === 'fluxer' ? 'fluxer' : 'kryoto' }
  } catch {
    return { pinned: [], chatProvider: 'kryoto' }
  }
}
let state: State = read()
const listeners = new Set<() => void>()
const set = (next: State) => {
  state = next
  try {
    localStorage.setItem(KEY, JSON.stringify(next))
  } catch {
    /* only a cache */
  }
  listeners.forEach((l) => l())
}

export function useSitesState(): State {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn)
      return () => listeners.delete(fn)
    },
    () => state,
  )
}

/** The account's copy, at sign-in and when Kryoto comes back to the front: it wins when it has one. */
export function useSitesSync(token: string | null) {
  useEffect(() => {
    if (!token) return
    let alive = true
    let last = 0
    const run = () => void sendChanges(token).then(() => { last = Date.now(); return acct<{ preferences?: { pinnedSites?: PinnedSite[] | null; chatProvider?: ChatProvider | null } }>(token, '/api/account/ui-preferences') })
      .then((r) => {
        const p = r.preferences
        if (!alive || !p || Object.keys(unsent).length) return
        set({
          pinned: Array.isArray(p.pinnedSites) ? p.pinnedSites : state.pinned,
          chatProvider: p.chatProvider === 'fluxer' || p.chatProvider === 'kryoto' ? p.chatProvider : state.chatProvider,
        })
      })
      .catch(() => {})
    run()
    const again = () => {
      if (document.visibilityState === 'visible' && Date.now() - last > 60_000) run()
    }
    document.addEventListener('visibilitychange', again)
    return () => {
      alive = false
      unsent = {}
      document.removeEventListener('visibilitychange', again)
    }
  }, [token])
}

/** Changes the account does not have yet: sent again with the next sync when a send failed. */
let unsent: Record<string, unknown> = {}
async function sendChanges(token: string) {
  if (!Object.keys(unsent).length) return
  const body = unsent
  unsent = {}
  try {
    await acct(token, '/api/account/ui-preferences', { method: 'PATCH', body })
  } catch (e) {
    unsent = { ...body, ...unsent }
    throw e
  }
}

async function save(token: string | null, next: State, body: Record<string, unknown>) {
  set(next)
  if (!token) return
  unsent = { ...unsent, ...body }
  await sendChanges(token)
}

export function siteAddress(typed: string): string | null {
  const text = typed.trim()
  if (!text || /\s/.test(text)) return null
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`)
    u.username = u.password = ''
    return (u.protocol === 'https:' || u.protocol === 'http:') && u.hostname.includes('.') && !u.hostname.endsWith('.localhost') ? u.toString() : null
  } catch {
    return null
  }
}

export const siteName = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

export function pinSite(token: string | null, url: string, title: string) {
  if (state.pinned.some((s) => s.url.replace(/\/$/, '') === url.replace(/\/$/, '')) || state.pinned.length >= MAX_PINNED) return Promise.resolve()
  const id = `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`.slice(0, 24)
  const pinned = [...state.pinned, { id, url, title: title.trim().slice(0, 60) || siteName(url) }]
  return save(token, { ...state, pinned }, { pinnedSites: pinned })
}
export function unpinSite(token: string | null, id: string) {
  const pinned = state.pinned.filter((s) => s.id !== id)
  return save(token, { ...state, pinned }, { pinnedSites: pinned })
}
export const setChatProvider = (token: string | null, chatProvider: ChatProvider) => save(token, { ...state, chatProvider }, { chatProvider })

/** Open a site over Kryoto in the browser's Custom Tab; the plain browser where there is none. */
export function openSite(url: string) {
  if (!isTauri()) return void openExternal(url)
  void mobileAction('openSite', { url }).catch(() => void openExternal(url))
}
