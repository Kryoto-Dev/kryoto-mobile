import { useEffect, useState } from 'react'
import { FlaskConical, MessageSquarePlus, X } from '@/ui/pixel-icons'
import { Button, IconButton } from '@/ui'
import { RichText } from '@/rich/RichText'
import { IS_PREVIEW_BUILD } from '@/lib/endpoint'
import { API, openExternal } from '@/mobile/auth'
import { request } from '@/mobile/net'
import { Note, useBackCloses } from '@/mobile/parts'
import { useI18n, useT } from '@/i18n'
import type { Translator } from '@/i18n/core'
import { dateLocale } from '@/mobile/format'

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

function roundEnds({ t, language }: Translator, iso: string | null | undefined): string | null {
  if (!iso) return null
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return null
  const day = d.toLocaleDateString(dateLocale(language, 'en-GB'), { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })
  const time = d.toLocaleTimeString(dateLocale(language, 'en-GB'), { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'UTC' })
  return t('shell.previewWelcome.endsAt', { day, time })
}

/** "Preview" beside Report: always there in the Preview, opens the sheet below. `top`: at the top, clear of the welcome's buttons. */
export function PreviewPill({ onOpen, top = false }: { onOpen: () => void; top?: boolean }) {
  const t = useT()
  if (!IS_PREVIEW_BUILD) return null
  return (
    <button
      type="button"
      data-screenshot-skip
      onClick={onOpen}
      aria-label={t('mobile.preview.aboutKryotoMobilePreview')}
      className={`kryo-pill fixed ${top ? 'top-[calc(var(--sat)+0.75rem)]' : 'bottom-[calc(var(--sab)+4.75rem)]'} right-[6.75rem] z-40 flex h-9 items-center gap-1.5 border border-primary bg-card px-3 text-[10px] font-bold uppercase tracking-wider text-primary shadow-lg`}
    >
      <FlaskConical className="size-3.5" aria-hidden />
      {t('shell.previewWelcome.pill')}
    </button>
  )
}

/** What the Preview is and how to help, as a full-screen sheet. */
export function PreviewSheet({ round, onClose }: { round: PreviewRound | null; onClose: () => void }) {
  const i18n = useI18n()
  const { t } = i18n
  useBackCloses(true, onClose)
  const reward = typeof round?.rewardKryos === 'number' && round.rewardKryos > 0 ? round.rewardKryos : null
  const words = round?.body?.trim() || null
  const ends = roundEnds(i18n, round?.endsAt)
  const page = `${API}/preview${round?.slug ? `/${encodeURIComponent(round.slug)}` : ''}`
  return (
    <div data-screenshot-skip className="kryo-fade absolute inset-0 z-[90] overflow-y-auto overscroll-contain bg-background pb-[calc(var(--sab)+1.5rem)] pt-[var(--sat)]">
      <header className="flex h-14 items-center gap-3 px-4">
        <FlaskConical className="size-4 text-primary" aria-hidden />
        <h1 className="grow text-sm font-bold text-foreground">{t('shell.previewWelcome.title')}</h1>
        <IconButton label={t('chat.pane.close')} onClick={onClose}>
          <X className="size-4" />
        </IconButton>
      </header>
      <div className="mx-auto grid w-full max-w-sm gap-3 px-5 pt-2 text-sm leading-relaxed text-foreground">
        {words ? (
          <div className="grid gap-1.5 border-b border-border pb-3">
            <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">{t('shell.previewWelcome.whatToTest')}</p>
            <RichText text={words} className="whitespace-pre-line break-words text-sm text-foreground" />
          </div>
        ) : null}
        <p>{t('shell.previewWelcome.nextUpdate')}</p>
        <p>{t('shell.previewWelcome.mayBeBroken')}</p>
        <p>{t('shell.previewWelcome.isReal')}</p>
        <p>{t('mobile.preview.kryotoMobilePreviewInstallsBeside')}</p>
        <p>{t('mobile.preview.toTellUsAboutSomething')}</p>
        <span aria-hidden className="kryo-pill inline-flex h-9 w-fit items-center gap-1.5 border border-border bg-card px-3 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
          <MessageSquarePlus className="size-3.5" />
          {t('shell.previewReport.report')}
        </span>
        <Note>{t('shell.previewWelcome.reportSignedOut')}</Note>
        <p>
          {reward !== null
            ? t('shell.previewWelcome.rewardKryos', { kryos: reward })
            : t('shell.previewWelcome.rewardBadge')}
        </p>
        {ends ? <p>{t('shell.previewWelcome.roundEnds', { ends })}</p> : null}
        <Note>{t('shell.previewWelcome.updatesItself')}</Note>
        <button type="button" onClick={() => void openExternal(page)} className="justify-self-start text-sm text-foreground underline underline-offset-2">
          {words ? t('shell.previewWelcome.roundPage') : t('shell.previewWelcome.everythingToTest')}
        </button>
        <Button variant="primary" size="lg" onClick={onClose}>
          {t('bigpicture.setup.gotIt')}
        </Button>
      </div>
    </div>
  )
}
