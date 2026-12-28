import type { PhoneLook, PhoneSnapshot } from '@/mobile/types'

/** Typed localStorage. A read that fails or finds junk gives the default. */

export type LanLink = { host: string; token: string; installId: string; name: string }
export type RelayLink = { installId: string; name: string }
export type Links = { lan?: LanLink; relay?: RelayLink }
export type ViewMode = 'grid' | 'list'
export type SortMode = 'alpha' | 'recent' | 'playtime' | 'added' | 'size'

const KEYS = {
  token: 'kryoto.mobile.token',
  guest: 'kryoto.mobile.guest',
  link: 'kryoto.mobile.link',
  view: 'kryoto.mobile.view',
  sort: 'kryoto.mobile.sort',
  snapshot: 'kryoto.mobile.snapshot',
  look: 'kryoto.mobile.look',
  notifications: 'kryoto.mobile.notifications',
  chatHere: 'kryo.chat.here',
  nodes: 'kryoto.mobile.nodes',
  connect: 'kryoto.mobile.connect',
  connectNew: 'kryoto.mobile.connect.new',
} as const

/** Settings > How Kryoto connects (kryoto-node docs/CONNECTING.md): Automatic, or only Kryoto's servers. */
export type Connect = 'auto' | 'kryoto'

function read(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function write(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key)
    else localStorage.setItem(key, value)
  } catch {
    /* storage full or unavailable: the setting just does not stick */
  }
}

function readJson<T>(key: string): T | null {
  const raw = read(key)
  if (!raw) return null
  try {
    return JSON.parse(raw) as T
  } catch {
    return null
  }
}

const isString = (v: unknown): v is string => typeof v === 'string' && v.length > 0

export const store = {
  token: (): string | null => read(KEYS.token),
  setToken: (t: string | null) => write(KEYS.token, t),

  guest: (): boolean => read(KEYS.guest) === '1',
  setGuest: (on: boolean) => write(KEYS.guest, on ? '1' : null),

  link: (): Links => {
    const raw = readJson<Links>(KEYS.link)
    const out: Links = {}
    const lan = raw?.lan
    if (lan && isString(lan.host) && isString(lan.token) && isString(lan.installId) && typeof lan.name === 'string') out.lan = lan
    const relay = raw?.relay
    if (relay && isString(relay.installId) && typeof relay.name === 'string' && (!out.lan || out.lan.installId === relay.installId)) out.relay = relay
    return out
  },
  setLink: (l: Links) => write(KEYS.link, l.lan || l.relay ? JSON.stringify(l) : null),

  view: (): ViewMode => (read(KEYS.view) === 'list' ? 'list' : 'grid'),
  setView: (v: ViewMode) => write(KEYS.view, v),

  sort: (): SortMode => {
    const v = read(KEYS.sort)
    return v === 'recent' || v === 'playtime' || v === 'added' || v === 'size' ? v : 'alpha'
  },
  setSort: (s: SortMode) => write(KEYS.sort, s),

  snapshot: (): PhoneSnapshot | null => {
    const s = readJson<PhoneSnapshot>(KEYS.snapshot)
    return s && s.protocol === 1 && Array.isArray(s.games) && Array.isArray(s.running) ? s : null
  },
  setSnapshot: (s: PhoneSnapshot | null) => write(KEYS.snapshot, s ? JSON.stringify(s) : null),

  /** The last look a PC sent, so the app opens in it before the PC answers. */
  look: (): PhoneLook | null => {
    const l = readJson<PhoneLook>(KEYS.look)
    return l && typeof l.palette === 'string' && typeof l.radius === 'string' && typeof l.theme === 'string' ? l : null
  },
  setLook: (l: PhoneLook | null) => write(KEYS.look, l ? JSON.stringify(l) : null),

  /** What Android may be sent; the keys are `MOBILE_NOTIFICATIONS` in platform.ts. */
  notifications: (): Record<string, unknown> => readJson<Record<string, unknown>>(KEYS.notifications) ?? {},
  setNotifications: (prefs: Record<string, boolean>) => write(KEYS.notifications, JSON.stringify(prefs)),

  /** Chat has worked in this app before: start it with the app, so calls ring. */
  chatHere: (): boolean => read(KEYS.chatHere) === '1',
  setChatHere: () => write(KEYS.chatHere, '1'),

  /** When Later was pressed on this version's update prompt, in ms. */
  updateLater: (version: string): number => Number(read(`kryoto.mobile.update.${version}`) ?? 0),
  setUpdateLater: (version: string) => write(`kryoto.mobile.update.${version}`, String(Date.now())),

  /**
   * How Kryoto connects. Before it, the phone had a "Download from Kryoto
   * Nodes" switch (`kryoto.mobile.nodes`, '0' when off): off reads as Only
   * Kryoto's servers until a choice is saved, which replaces it.
   */
  connect: (): Connect => {
    const v = read(KEYS.connect)
    if (v === 'kryoto' || v === 'auto') return v
    return read(KEYS.nodes) === '0' ? 'kryoto' : 'auto'
  },
  /** Whether the choice was made (on the first start, or kept for an install from before it). */
  connectChosen: (): boolean => {
    const v = read(KEYS.connect)
    return v === 'kryoto' || v === 'auto'
  },
  setConnect: (c: Connect) => {
    write(KEYS.connect, c)
    write(KEYS.nodes, null)
    window.dispatchEvent(new Event('mobile-preferences'))
  },
  /** The setting is new to a player who had the app before it: Settings marks it until it is opened. */
  connectNew: (): boolean => read(KEYS.connectNew) === '1',
  setConnectSeen: () => {
    if (read(KEYS.connectNew) === null) return
    write(KEYS.connectNew, null)
    window.dispatchEvent(new Event('mobile-preferences'))
  },
}

/**
 * An install from before "How Kryoto connects" is never asked on its start
 * (the owner: no pop-ups for existing players): it keeps what it had (Automatic,
 * or Only Kryoto's servers if its nodes switch was off) and gets the
 * new-setting dot instead. Told apart from a first start by what the app had
 * saved before this ran: a session, a guest, a linked PC or any of its settings.
 */
function keepChoiceForEarlierInstall() {
  if (store.connectChosen()) return
  let earlier = false
  try {
    for (let i = 0; i < localStorage.length && !earlier; i++) earlier = localStorage.key(i)?.startsWith('kryoto.mobile.') ?? false
  } catch {
    return
  }
  if (!earlier) return
  write(KEYS.connect, store.connect())
  write(KEYS.nodes, null)
  write(KEYS.connectNew, '1')
}
keepChoiceForEarlierInstall()
