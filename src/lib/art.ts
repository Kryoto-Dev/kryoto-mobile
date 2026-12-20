import { useCallback, useEffect, useState } from 'react'
import { siteUrl } from '@/mobile/auth'
import { logWarn } from '@/lib/log'

/**
 * Kryoto Mobile's answer to Kryoto Desktop's lib/art.ts, for the screens and
 * parts shared with it (the chat screens, library/Art.tsx): no art cache on
 * disk here, the address as it is. The rest is Desktop's, so a picture behaves
 * the same in both apps: tried in order, a failure asked again a minute on,
 * when the connection is back or on Try again, and each picture's average
 * colour kept on the phone for its next loading box.
 */
export const artSrc = (url: string | null | undefined): string | null => siteUrl(url?.trim() || null)

const failed = new Set<string>()
const loaded = new Set<string>()

/** Say once that an image did not load (not when offline: that is expected). */
export function reportArt(url: string, where: string) {
  if (failed.has(url)) return
  failed.add(url)
  if (typeof navigator === 'undefined' || navigator.onLine) logWarn('art', `${where}: ${url} did not load`)
}

const sizes = new Map<string, { width: number; height: number }>()
/** Addresses that failed, and when: skipped for a minute, then asked again. Never final for the session. */
const broken = new Map<string, number>()
const RETRY_AFTER_MS = 60_000
function isBroken(src: string): boolean {
  const at = broken.get(src)
  if (at === undefined) return false
  if (Date.now() - at < RETRY_AFTER_MS) return true
  broken.delete(src)
  return false
}
const againListeners = new Set<() => void>()
function lookAgain() {
  againListeners.forEach((fn) => fn())
}
if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    if (!broken.size) return
    broken.clear()
    lookAgain()
  })
}

/**
 * Each picture's average colour, kept on this phone (Desktop's numbers): next
 * time the same picture loads, its box is already its colour. Learned from a
 * 1x1 draw once a picture has loaded, while the app is idle; a host that does
 * not allow reading its pixels simply has none.
 */
const TINT_KEY = 'kryo-art-tints'
const TINT_MAX = 600
let tints: Map<string, string> | null = null
function tintMap(): Map<string, string> {
  if (tints) return tints
  tints = new Map()
  try {
    const raw = JSON.parse(localStorage.getItem(TINT_KEY) ?? '[]') as unknown
    if (Array.isArray(raw)) for (const e of raw) if (Array.isArray(e) && typeof e[0] === 'string' && typeof e[1] === 'string') tints.set(e[0], e[1])
  } catch {
    // A broken copy: start again.
  }
  return tints
}
let tintSave = 0
function saveTints() {
  window.clearTimeout(tintSave)
  tintSave = window.setTimeout(() => {
    try {
      localStorage.setItem(TINT_KEY, JSON.stringify([...tintMap()].slice(-TINT_MAX)))
    } catch {
      // Storage full or refused: the colours are a nicety.
    }
  }, 2000)
}
const learning = new Set<string>()
/** Learn a loaded picture's average colour (also for pictures drawn outside useArt: mobile/parts.tsx Poster). */
export function learnTint(src: string) {
  if (typeof document === 'undefined' || tintMap().has(src) || learning.has(src)) return
  learning.add(src)
  const idle = (fn: () => void) => (typeof window.requestIdleCallback === 'function' ? window.requestIdleCallback(fn, { timeout: 4000 }) : setTimeout(fn, 500))
  idle(() => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.decoding = 'async'
    img.onload = () => {
      try {
        const c = document.createElement('canvas')
        c.width = c.height = 1
        const g = c.getContext('2d', { willReadFrequently: true })
        if (!g) return
        g.drawImage(img, 0, 0, 1, 1)
        const [r, gr, b] = g.getImageData(0, 0, 1, 1).data
        const map = tintMap()
        map.delete(src)
        map.set(src, `rgb(${r} ${gr} ${b})`)
        while (map.size > TINT_MAX) map.delete(map.keys().next().value as string)
        saveTints()
      } catch {
        // Pixels not readable from this host.
      } finally {
        learning.delete(src)
      }
    }
    img.onerror = () => learning.delete(src)
    img.src = src
  })
}
/** The average colour of the first of these pictures this phone has seen, if any (for a loading box). */
export function artTint(candidates: (string | null | undefined)[]): string | undefined {
  for (const c of candidates) {
    const src = artSrc(c)
    const t = src ? tintMap().get(src) : undefined
    if (t) return t
  }
  return undefined
}

function probe(src: string): Promise<boolean> {
  if (loaded.has(src)) return Promise.resolve(true)
  if (isBroken(src)) return Promise.resolve(false)
  return new Promise((resolve) => {
    const img = new Image()
    img.decoding = 'async'
    img.onload = () => {
      loaded.add(src)
      sizes.set(src, { width: img.naturalWidth, height: img.naturalHeight })
      learnTint(src)
      resolve(true)
    }
    img.onerror = () => {
      broken.set(src, Date.now())
      resolve(false)
    }
    img.src = src
  })
}

export type ArtState = {
  src: string | null
  status: 'loading' | 'ready' | 'none'
  width?: number
  height?: number
  /** `none` because every candidate failed to load (not because there is no art): Try again can help. */
  failed?: boolean
}

function ready(src: string): ArtState {
  return { src, status: 'ready', ...sizes.get(src) }
}

function known(list: string[]): { state: ArtState; from: number } {
  for (let i = 0; i < list.length; i++) {
    const src = artSrc(list[i])
    if (!src || isBroken(src)) continue
    if (loaded.has(src)) return { state: ready(src), from: list.length }
    return { state: { src: null, status: 'loading' }, from: i }
  }
  return { state: { src: null, status: 'none', failed: list.some((c) => !!artSrc(c)) }, from: list.length }
}

/** The first of `candidates` that loads: `loading` while it looks, then `ready`, or `none`. */
export function useArt(candidates: (string | null | undefined)[], where: string): ArtState & { retry: () => void } {
  const list = candidates.filter((c): c is string => !!c?.trim())
  const key = list.join('\n')
  const [state, setState] = useState<ArtState>(() => known(list).state)
  const [again, setAgain] = useState(0)
  useEffect(() => {
    const fn = () => setAgain((n) => n + 1)
    againListeners.add(fn)
    return () => void againListeners.delete(fn)
  }, [])
  const retry = useCallback(() => {
    for (const c of key.split('\n')) {
      const src = artSrc(c)
      if (src) broken.delete(src)
    }
    lookAgain()
  }, [key])
  useEffect(() => {
    let cancelled = false
    const start = known(list)
    setState(start.state)
    if (start.from >= list.length) {
      if (start.state.status === 'none' && list[0]) reportArt(list[0], where)
      return
    }
    void (async () => {
      for (const url of list.slice(start.from)) {
        const src = artSrc(url)
        if (!src) continue
        if (await probe(src)) {
          if (!cancelled) setState(ready(src))
          return
        }
        if (cancelled) return
      }
      if (list[0]) reportArt(list[0], where)
      if (!cancelled) setState({ src: null, status: 'none', failed: true })
    })()
    return () => {
      cancelled = true
    }
    // `key` stands for the list.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, where, again])
  return { ...state, retry }
}

/** Steam's 2x library hero first, the small one behind it (Desktop's rule). */
export function withSharpHeroes(candidates: (string | null | undefined)[]): (string | null | undefined)[] {
  return candidates.flatMap((c) => {
    const big = c?.replace(/\/library_hero\.jpg(?=$|\?)/, '/library_hero_2x.jpg')
    return big && big !== c ? [big, c] : [c]
  })
}
