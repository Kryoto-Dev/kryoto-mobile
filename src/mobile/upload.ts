import { useEffect, useRef, useState } from 'react'
import { request } from '@/mobile/net'
import { API } from '@/mobile/auth'
import { useI18n } from '@/i18n'
import { DEFAULT_LANGUAGE } from '@/i18n/languages'

/**
 * The games still arriving on kryo.to (`/api/games/uploading`), and how far
 * along each reads. The numbers and bands are kryo.to's own
 * (lib/upload-slot.ts), so a card here says what the same card on the site says.
 */

export type UploadPhase = 'downloading' | 'cracking' | 'uploading' | 'finishing' | 'reviewing' | 'live'

export type UploadSlot = {
  id: string
  title: string
  cover: string
  slug: string | null
  phase: UploadPhase
  /** 0..100 within the current phase. */
  percent: number
  /** Its game is marked adult. */
  nsfw?: boolean
}

/** Message keys. */
export const PHASE_LABEL: Record<UploadPhase, string> = {
  downloading: 'mobile.soon.phase.downloading',
  cracking: 'mobile.soon.phase.cracking',
  uploading: 'mobile.soon.phase.uploading',
  finishing: 'mobile.soon.phase.finishing',
  reviewing: 'mobile.soon.phase.reviewing',
  live: 'mobile.soon.phase.ready',
}

/** Which of kryo.to's word lists names each phase. */
const PHASE_WORDS: Record<UploadPhase, string> = {
  downloading: 'downloading',
  cracking: 'cracking',
  uploading: 'uploading',
  finishing: 'publishing',
  reviewing: 'reviewing',
  live: 'generic',
}

/** The stretch of the whole journey each phase owns, 0..1. */
const BAND: Record<UploadPhase, { from: number; to: number }> = {
  downloading: { from: 0, to: 0.18 },
  cracking: { from: 0.18, to: 0.3 },
  uploading: { from: 0.3, to: 0.8 },
  finishing: { from: 0.8, to: 0.95 },
  reviewing: { from: 0.95, to: 0.95 },
  live: { from: 1, to: 1 },
}

const MIN_VISIBLE = 0.04

/** A real number is being reported for this slot right now. */
export function hasProgress(slot: Pick<UploadSlot, 'phase' | 'percent'>): boolean {
  if (slot.phase === 'reviewing' || slot.phase === 'live') return false
  return slot.percent > 0
}

/** How much of the whole journey is done, 0..1. Only ever moves forward. */
export function revealOf(slot: Pick<UploadSlot, 'phase' | 'percent'>): number {
  const band = BAND[slot.phase]
  const within = hasProgress(slot) ? Math.min(Math.max(slot.percent, 0), 100) / 100 : 0
  return Math.max(band.from + (band.to - band.from) * within, MIN_VISIBLE)
}

/** How much of the NAME has arrived, 0..1: complete once the bytes have landed. */
export function nameRevealOf(slot: Pick<UploadSlot, 'phase' | 'percent'>): number {
  switch (slot.phase) {
    case 'downloading':
    case 'cracking':
    case 'uploading':
      return Math.min(revealOf(slot) / BAND.uploading.to, 1)
    default:
      return 1
  }
}

const POLL_ACTIVE_MS = 4000
const POLL_IDLE_MS = 8000

/** Polls the in-flight uploads while the app is on screen. A page that cannot reach it shows none. */
export function useUploadSlots(): UploadSlot[] {
  const [slots, setSlots] = useState<UploadSlot[]>([])
  const last = useRef('')
  const count = useRef(0)

  useEffect(() => {
    let alive = true
    let timer = 0
    const poll = async () => {
      if (!alive) return
      if (document.visibilityState === 'visible') {
        try {
          const { json } = await request<{ slots?: UploadSlot[] }>(`${API}/api/games/uploading`)
          const next = json.slots ?? []
          count.current = next.length
          // Only a change repaints: the same JSON parses to new objects every time.
          const sig = JSON.stringify(next)
          if (alive && sig !== last.current) {
            last.current = sig
            setSlots(next)
          }
        } catch {
          /* keep what is on screen */
        }
      }
      if (alive) timer = window.setTimeout(() => void poll(), count.current > 0 ? POLL_ACTIVE_MS : POLL_IDLE_MS)
    }
    const wake = () => {
      if (document.visibilityState !== 'visible') return
      window.clearTimeout(timer)
      void poll()
    }
    void poll()
    document.addEventListener('visibilitychange', wake)
    return () => {
      alive = false
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', wake)
    }
  }, [])

  return slots
}

type WordFile = { swapSeconds?: number; phases?: Record<string, string[]> }

const FALLBACK: Record<string, string[]> = {
  generic: ['Working', 'Whirring', 'Tinkering'],
  uploading: ['Uploading', 'Heaving', 'Shipping'],
  publishing: ['Finishing touches', 'Tidying up', 'Last look'],
  reviewing: ['Review pending', 'Waiting on a human'],
}

/** kryo.to's list of progress words, fetched once and shared. */
let words: Promise<WordFile> | null = null
function loadWords(): Promise<WordFile> {
  return (words ??= request<WordFile>(`${API}/loading-words.json`)
    .then((r) => r.json)
    .catch(() => ({})))
}

function seedOf(text: string): number {
  let h = 0
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) | 0
  return Math.abs(h)
}

/** One word for this slot's phase, swapped every few seconds; each slot has its own place in the rotation. */
export function useLoadingWord(slot: Pick<UploadSlot, 'id' | 'phase'>): string {
  const { t, language } = useI18n()
  const [file, setFile] = useState<WordFile>({})
  const [tick, setTick] = useState(0)
  useEffect(() => {
    let alive = true
    void loadWords().then((f) => alive && setFile(f))
    return () => {
      alive = false
    }
  }, [])
  const offset = seedOf(slot.id)
  const swapMs = Math.max((file.swapSeconds ?? 4) * 1000, 1000)
  useEffect(() => {
    let interval = 0
    const first = window.setTimeout(() => {
      setTick((n) => n + 1)
      // No new word while the app is in the background.
      interval = window.setInterval(() => document.hidden || setTick((n) => n + 1), swapMs)
    }, swapMs * ((offset % 16) / 16))
    return () => {
      window.clearTimeout(first)
      window.clearInterval(interval)
    }
  }, [swapMs, offset])
  // The list is English and playful; in another language the step's own name says it.
  if (language !== DEFAULT_LANGUAGE) return t(PHASE_LABEL[slot.phase])
  const key = PHASE_WORDS[slot.phase]
  const list = file.phases?.[key]?.length ? file.phases[key] : (FALLBACK[key] ?? FALLBACK.generic)
  return list?.[(key.length * 7 + offset + tick) % list.length] ?? t(PHASE_LABEL[slot.phase])
}
