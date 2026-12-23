import { useEffect, useState } from 'react'
import { FlaskConical, MessageSquarePlus, X } from '@/ui/pixel-icons'
import { Button, IconButton } from '@/ui'
import { RichText } from '@/rich/RichText'
import { IS_PREVIEW_BUILD } from '@/lib/endpoint'
import { API, openExternal } from '@/mobile/auth'
import { request } from '@/mobile/net'
import { Note, useBackCloses } from '@/mobile/parts'

/**
 * Kryoto Mobile Preview says what it is (owner, 2026-12-04), as Kryoto Desktop
 * Preview does (its src/shell/PreviewWelcome.tsx) and in preview.kryo.to's own
 * words where they say the same: a "Preview" pill beside Report, a sheet shown
 * once per install and again for a new round (or new "What to test" words),
 * and the same sheet from the pill. Preview builds only.
 */

export type PreviewRound = { id: string; slug: string | null; title: string | null; body: string | null; rewardKryos: number | null; endsAt: string | null }

const SEEN_KEY = 'kryo.preview.welcome'

export function welcomeKey(round: PreviewRound | null): string {
  if (!round?.id) return `version:${__APP_VERSION__.split('.').slice(0, 2).join('.')}`
  const words = round.body?.trim() ?? ''
  let h = 0
  for (let i = 0; i < words.length; i++) h = (h * 31 + words.charCodeAt(i)) | 0
  return `round:${round.id}:${h}`
}

const seen = () => {
  try {
    return localStorage.getItem(SEEN_KEY)
  } catch {
    return null
  }
}

/** The round the account is in now (`/api/preview/me`), and whether the sheet is due. */
export function usePreviewRound(token: string | null) {
  const [round, setRound] = useState<PreviewRound | null>(null)
  const [due, setDue] = useState(false)
  useEffect(() => {
    if (!IS_PREVIEW_BUILD) return
    let live = true
    const ask = token
      ? request<{ campaigns?: (PreviewRound & { live?: boolean })[] }>(`${API}/api/preview/me`, { token })
          .then((r) => r.json.campaigns?.find((c) => c.live) ?? null)
          .catch(() => null)
      : Promise.resolve(null)
    void ask.then((r) => {
      if (!live) return
      setRound(r)
      setDue(seen() !== welcomeKey(r))
    })
    return () => {
      live = false
    }
  }, [token])
  const dismiss = () => {
    try {
      localStorage.setItem(SEEN_KEY, welcomeKey(round))
    } catch {
      /* only a reminder */
    }
    setDue(false)
  }
  return { round, due, dismiss }
}

function roundEnds(iso: string | null | undefined): string | null {
  if (!iso) return null
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return null
  const day = d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })
  const time = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'UTC' })
  return `${day} at ${time} UTC`
}

/** "Preview" beside Report: always there in the Preview, opens the sheet below. */
export function PreviewPill({ onOpen }: { onOpen: () => void }) {
  if (!IS_PREVIEW_BUILD) return null
  return (
    <button
      type="button"
      data-screenshot-skip
      onClick={onOpen}
      aria-label="About Kryoto Mobile Preview"
      className="kryo-pill fixed bottom-[calc(var(--sab)+4.75rem)] right-[6.75rem] z-40 flex h-9 items-center gap-1.5 border border-primary bg-card px-3 text-[10px] font-bold uppercase tracking-wider text-primary shadow-lg"
    >
      <FlaskConical className="size-3.5" aria-hidden />
      Preview
    </button>
  )
}

/** What the Preview is and how to help, as a full-screen sheet. */
export function PreviewSheet({ round, onClose }: { round: PreviewRound | null; onClose: () => void }) {
  useBackCloses(true, onClose)
  const reward = typeof round?.rewardKryos === 'number' && round.rewardKryos > 0 ? round.rewardKryos : null
  const words = round?.body?.trim() || null
  const ends = roundEnds(round?.endsAt)
  const page = `${API}/preview${round?.slug ? `/${encodeURIComponent(round.slug)}` : ''}`
  return (
    <div data-screenshot-skip className="kryo-fade absolute inset-0 z-[90] overflow-y-auto overscroll-contain bg-background pb-[calc(var(--sab)+1.5rem)] pt-[var(--sat)]">
      <header className="flex h-14 items-center gap-3 px-4">
        <FlaskConical className="size-4 text-primary" aria-hidden />
        <h1 className="grow text-sm font-bold text-foreground">You&apos;re in the Kryoto Preview</h1>
        <IconButton label="Close" onClick={onClose}>
          <X className="size-4" />
        </IconButton>
      </header>
      <div className="mx-auto grid w-full max-w-sm gap-3 px-5 pt-2 text-sm leading-relaxed text-foreground">
        {words ? (
          <div className="grid gap-1.5 border-b border-border pb-3">
            <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">What to test this round</p>
            <RichText text={words} className="whitespace-pre-line break-words text-sm text-foreground" />
          </div>
        ) : null}
        <p>This is the next Kryoto update, before everyone else gets it.</p>
        <p>Some things may be broken. Finding them is the point.</p>
        <p>What you do here is real: your account, your library and your comments are the same as on kryo.to.</p>
        <p>Kryoto Mobile Preview installs beside your normal Kryoto Mobile, with its own settings and library.</p>
        <p>To tell us about something, press Report at the bottom right. It takes a picture of the screen and opens a short form.</p>
        <span aria-hidden className="kryo-pill inline-flex h-9 w-fit items-center gap-1.5 border border-border bg-card px-3 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
          <MessageSquarePlus className="size-3.5" />
          Report
        </span>
        <Note>Report works even when you cannot sign in.</Note>
        <p>
          {reward !== null
            ? `Every report we accept earns ${reward} Kryos, and your first accepted report earns the Preview tester badge.`
            : 'Your first accepted report earns the Preview tester badge.'}
        </p>
        {ends ? <p>This round ends on {ends}.</p> : null}
        <Note>The app updates itself to newer Preview builds.</Note>
        <button type="button" onClick={() => void openExternal(page)} className="justify-self-start text-sm text-foreground underline underline-offset-2">
          {words ? "The round's page" : 'Everything to test'}
        </button>
        <Button variant="primary" size="lg" onClick={onClose}>
          Got it
        </Button>
      </div>
    </div>
  )
}
