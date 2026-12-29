import { useEffect, useRef, useState } from 'react'
import { Camera, Inbox, MessageSquarePlus, Paperclip, Send, Sparkles, TriangleAlert, X } from '@/ui/pixel-icons'
import { Button, IconButton, Label } from '@/ui'
import { EmojiButton, RichTextarea } from '@/rich/RichEditor'
import { RichText } from '@/rich/RichText'
import { IS_PREVIEW_BUILD } from '@/lib/endpoint'
import { cn } from '@/lib/utils'
import { API } from '@/mobile/auth'
import { putUpload, request } from '@/mobile/net'
import { Block, Busy, Note, useBackCloses } from '@/mobile/parts'
import { PictureThumb, PictureViewer } from '@/ui/PictureViewer'
import { useT, T, useI18n } from '@/i18n'
import { Fault, wordsOf } from '@/mobile/said'
import { dateLocale } from '@/mobile/format'

/**
 * Report a bug / Suggest something in Kryoto Mobile Preview (kryo.to
 * docs/preview.md): a small button above the tab bar on every screen. It takes
 * a picture of the screen first (the app draws itself into an image, no
 * permission asked), then opens a short form. The version, the phone and the
 * screen go with it by themselves, and the form says so.
 */

type Kind = 'bug' | 'idea' | 'yours'
type Report = { id: string; kind: 'bug' | 'idea'; what: string; status: string; staffNote: string | null; rewardKryos: number; paid: boolean; createdAt: string }
/** Message keys. */
const STATUS: Record<string, string> = {
  new: 'shell.previewReport.statusNew',
  accepted: 'shell.previewReport.statusAccepted',
  fixed: 'shell.previewReport.statusFixed',
  duplicate: 'shell.previewReport.statusDuplicate',
  declined: 'shell.previewReport.statusDeclined',
}
const TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'video/mp4', 'video/webm']
const MAX = 8 * 1024 * 1024
/** A box of several lines takes the reader's box corners: the one-line field's pill would make it a capsule. */
const BOX = 'kryo-radius block w-full resize-none border border-border bg-background px-3 py-2 text-sm text-foreground outline-none transition-colors placeholder:text-muted-foreground focus:border-foreground'

async function screenshot(): Promise<Blob | null> {
  try {
    const { toBlob } = await import('html-to-image')
    const shot = toBlob(document.body, {
      width: window.innerWidth,
      height: window.innerHeight,
      pixelRatio: Math.min(window.devicePixelRatio || 1, 2),
      backgroundColor: getComputedStyle(document.body).backgroundColor,
      filter: (n) => !(n instanceof HTMLElement && n.hasAttribute('data-screenshot-skip')),
      cacheBust: false,
    })
    return await Promise.race([shot, new Promise<null>((r) => setTimeout(() => r(null), 8000))])
  } catch {
    return null
  }
}

/** This phone's diagnostic id: the same one each time, sent with a report made signed out. */
export function diagnosticId(): string {
  const key = 'kryo.preview.diagnostic'
  try {
    const have = localStorage.getItem(key)
    if (have && /^[a-z0-9-]{8,64}$/i.test(have)) return have
    const made = `mobile-${crypto.randomUUID()}`
    localStorage.setItem(key, made)
    return made
  } catch {
    return 'mobile-unknown-id'
  }
}

/** A report made signed out (sign-in may be what is broken), kept until there is an account to send it as. */
type Queued = { kind: 'bug' | 'idea'; what: string; steps: string; page: string; contact: string; shot: string | null }
const QUEUE_KEY = 'kryo.preview.queue'

function readQueue(): Queued[] {
  try {
    return JSON.parse(localStorage.getItem(QUEUE_KEY) ?? '[]') as Queued[]
  } catch {
    return []
  }
}

function writeQueue(list: Queued[]) {
  try {
    localStorage.setItem(QUEUE_KEY, JSON.stringify(list.slice(-5)))
  } catch {
    // A picture too big to keep: the words still are.
    try {
      localStorage.setItem(QUEUE_KEY, JSON.stringify(list.slice(-5).map((q) => ({ ...q, shot: null }))))
    } catch {
      /* nothing more to do */
    }
  }
}

const toDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result))
    r.onerror = () => reject(r.error)
    r.readAsDataURL(blob)
  })

/** One file up: kryo.to hands out an upload address, the phone puts the bytes there. */
async function upload(token: string, blob: Blob, name: string): Promise<string> {
  if (blob.size > MAX) throw new Fault('mobile.preview.tooLarge', { name })
  const { json } = await request<{ id: string; uploadUrl: string }>(`${API}/api/preview/reports/attachments`, { method: 'POST', token, body: { name, type: blob.type || 'image/png', size: blob.size } })
  const status = await putUpload(json.uploadUrl, blob.type ? blob : new Blob([blob], { type: 'image/png' }))
  if (status < 200 || status >= 300) throw new Fault('mobile.preview.uploadFailed', { name, status: String(status) })
  return json.id
}

async function sendReport(token: string, r: { kind: string; what: string; steps: string; page: string }, files: Blob[]) {
  const ids: string[] = []
  for (const [i, f] of files.entries()) ids.push(await upload(token, f, f instanceof File ? f.name : i === 0 ? 'screenshot.png' : `file-${i}.png`))
  await request(`${API}/api/preview/reports`, {
    method: 'POST',
    token,
    timeoutMs: 30_000,
    body: {
      kind: r.kind,
      what: r.what,
      steps: r.kind === 'bug' ? r.steps : '',
      attachments: ids,
      context: { app: 'mobile', version: __APP_VERSION__, os: 'Android', page: r.page, viewport: `${window.innerWidth}x${window.innerHeight}`, userAgent: navigator.userAgent },
    },
  })
}

/** Signed in now: the reports made signed out go, as this account, pictures included. */
export async function flushQueuedReports(token: string) {
  const list = readQueue()
  if (!list.length) return
  const left: Queued[] = []
  for (const q of list) {
    try {
      const shot = q.shot ? await (await fetch(q.shot)).blob() : null
      await sendReport(token, q, shot ? [shot] : [])
    } catch {
      left.push(q)
    }
  }
  writeQueue(left)
}

/**
 * Signed out: the words go at once to kryo.to's error reports with this
 * phone's diagnostic id and the contact line (Desktop does the same,
 * preview_report.rs), and the whole report waits for a sign-in.
 */
async function sendSignedOut(q: Queued): Promise<boolean> {
  writeQueue([...readQueue(), q])
  const line = [
    `Preview ${q.kind === 'idea' ? 'idea' : 'bug'} while signed out (Mobile): ${q.what.trim().slice(0, 1200)}`,
    q.steps.trim() ? `steps: ${q.steps.trim().slice(0, 800)}` : '',
    `page: ${q.page}`,
    q.contact.trim() ? `contact: ${q.contact.trim().slice(0, 120)}` : '',
    q.shot ? 'a picture kept on the phone, sent with the account once signed in' : '',
  ]
    .filter(Boolean)
    .join(' | ')
  try {
    await request(`${API}/api/desktop/reports`, {
      method: 'POST',
      body: { installId: diagnosticId(), version: __APP_VERSION__, os: 'android', account: null, entries: [{ at: Math.floor(Date.now() / 1000), level: 'error', scope: 'preview-report', message: line }] },
    })
    return true
  } catch {
    return false
  }
}

/** Report, always there in the Preview. `top`: at the top, clear of the welcome's buttons. */
export function PreviewReportButton({ token, page, username, top = false }: { token: string | null; page: string; username: string | null; top?: boolean }) {
  const t = useT()
  const [open, setOpen] = useState(false)
  const [taking, setTaking] = useState(false)
  const [shot, setShot] = useState<Blob | null>(null)
  // Signed out too: a tester who cannot sign in reports exactly that.
  if (!IS_PREVIEW_BUILD) return null
  return (
    <>
      <button
        type="button"
        data-screenshot-skip
        aria-label={t('shell.previewReport.buttonTitle')}
        disabled={taking}
        onClick={async () => {
          setTaking(true)
          setShot(await screenshot())
          setTaking(false)
          setOpen(true)
        }}
        className={cn('kryo-pill fixed right-4 z-40 flex h-9 items-center gap-1.5 border border-border bg-card px-3 text-[10px] font-bold uppercase tracking-wider text-muted-foreground shadow-lg', top ? 'top-[calc(var(--sat)+0.75rem)]' : 'bottom-[calc(var(--sab)+4.75rem)]')}
      >
        <MessageSquarePlus className="size-3.5" />
        {taking ? t('mobile.preview.picture') : t('shell.previewReport.report')}
      </button>
      {open ? <Sheet token={token} page={page} username={username} shot={shot} dropShot={() => setShot(null)} onClose={() => setOpen(false)} /> : null}
    </>
  )
}

function Sheet({ token, page, username, shot, dropShot, onClose }: { token: string | null; page: string; username: string | null; shot: Blob | null; dropShot: () => void; onClose: () => void }) {
  const t = useT()
  const signedOut = !token
  // Back closes the form (or its picture first), not the page under it: what was typed about that page went with it.
  useBackCloses(true, onClose)
  const [contact, setContact] = useState('')
  const [queuedSent, setQueuedSent] = useState<boolean | null>(null)
  const [kind, setKind] = useState<Kind>('bug')
  const [what, setWhat] = useState('')
  const [steps, setSteps] = useState('')
  const [files, setFiles] = useState<File[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sent, setSent] = useState(false)
  const box = useRef<HTMLTextAreaElement>(null)
  const stepsBox = useRef<HTMLTextAreaElement>(null)
  const picker = useRef<HTMLInputElement>(null)
  const [shotUrl, setShotUrl] = useState<string | null>(null)
  const [shotOpen, setShotOpen] = useState(false)
  useEffect(() => {
    if (!shot) return setShotUrl(null)
    const u = URL.createObjectURL(shot)
    setShotUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [shot])

  async function send() {
    setError(null)
    if (!what.trim()) return setError(kind === 'bug' ? t('shell.previewReport.sayWhatHappened') : t('shell.previewReport.sayWhatYouWouldLike'))
    setBusy(true)
    try {
      if (signedOut) {
        const picture = shot ? await toDataUrl(new Blob([shot], { type: 'image/png' })).catch(() => null) : null
        setQueuedSent(await sendSignedOut({ kind: kind === 'idea' ? 'idea' : 'bug', what, steps, page, contact, shot: picture }))
      } else {
        await sendReport(token, { kind, what, steps, page }, [...(shot ? [new Blob([shot], { type: 'image/png' })] : []), ...files])
      }
      setSent(true)
    } catch (e) {
      setError(e instanceof Error ? wordsOf(t, e) : t('shell.previewReport.couldNotSend'))
    } finally {
      setBusy(false)
    }
  }

  // Fixed, not absolute: over Welcome and the sign-in it is drawn inside an empty box, and "all of it" was nothing.
  return (
    <div data-screenshot-skip className="kryo-fade fixed inset-0 z-[70] overflow-y-auto overscroll-contain bg-background pb-[calc(var(--sab)+1.5rem)] pt-[var(--sat)]">
      <header className="flex h-14 items-center gap-3 px-4">
        <div role="tablist" className="kryo-pill flex grow-0 items-center gap-1 border border-border p-0.5">
          {(signedOut ? (['bug', 'idea'] as const) : (['bug', 'idea', 'yours'] as const)).map((k) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={kind === k}
              onClick={() => setKind(k)}
              className={cn('kryo-pill flex h-8 items-center gap-1.5 px-3 text-[11px] uppercase tracking-wider', kind === k ? 'bg-primary font-bold text-primary-foreground' : 'text-muted-foreground')}
            >
              {k === 'bug' ? <TriangleAlert className="size-3.5" /> : k === 'idea' ? <Sparkles className="size-3.5" /> : <Inbox className="size-3.5" />}
              {k === 'bug' ? t('shell.previewReport.tabBug') : k === 'idea' ? t('shell.previewReport.tabIdea') : t('shell.previewReport.tabYours')}
            </button>
          ))}
        </div>
        <span className="grow" />
        <IconButton label={t('chat.pane.close')} onClick={onClose}>
          <X className="size-4" />
        </IconButton>
      </header>
      <div className="mx-auto grid w-full max-w-sm gap-4 px-5 pt-2">
        {kind === 'yours' && token ? (
          <Yours token={token} />
        ) : sent && signedOut ? (
          <Block className="justify-items-center text-center">
            <Send className="size-6 text-muted-foreground" />
            <p className="text-sm font-bold text-foreground">{queuedSent ? t('shell.previewReport.sentThanks') : t('mobile.preview.savedOnThisPhone')}</p>
            <Note>
              {t(queuedSent ? 'mobile.preview.staffCanRead' : 'mobile.preview.notReached')}
            </Note>
            <Note>
              <T k="mobile.preview.diagnosticId" vars={{ id: diagnosticId() }} tags={{ b: (c) => <span className="select-all font-bold text-foreground">{c}</span> }} />
            </Note>
            <Button onClick={onClose}>{t('bigpicture.setup.done')}</Button>
          </Block>
        ) : sent ? (
          <Block className="justify-items-center text-center">
            <Send className="size-6 text-muted-foreground" />
            <p className="text-sm font-bold text-foreground">{t('shell.previewReport.sentThanks')}</p>
            <Note>{t('shell.previewReport.staffReadEvery')}</Note>
            <Button onClick={() => setKind('yours')}>{t('shell.previewReport.seeUnderYours')}</Button>
          </Block>
        ) : (
          <>
            <div className="grid gap-1.5">
              <Label>{kind === 'bug' ? t('shell.previewReport.whatHappenedLabel') : t('shell.previewReport.whatYouWouldLikeLabel')}</Label>
              <div className="relative">
                <RichTextarea ref={box} aria-label={t('shell.previewReport.whatHappened')} rows={4} maxLength={4000} className={BOX} value={what} onValueChange={setWhat} />
                <EmojiButton target={box} value={what} onValueChange={setWhat} className="absolute bottom-1.5 right-1.5" />
              </div>
            </div>
            {kind === 'bug' ? (
              <div className="grid gap-1.5">
                <Label>{t('shell.previewReport.stepsLabel')}</Label>
                <div className="relative">
                  <RichTextarea ref={stepsBox} aria-label={t('shell.previewReport.steps')} rows={3} maxLength={4000} className={BOX} value={steps} onValueChange={setSteps} />
                  <EmojiButton target={stepsBox} value={steps} onValueChange={setSteps} className="absolute bottom-1.5 right-1.5" />
                </div>
              </div>
            ) : null}
            <div className="grid gap-1.5">
              <Label>{t('shell.previewReport.picture')}</Label>
              {shotUrl ? (
                <div className="kryo-radius relative overflow-hidden border border-border">
                  <PictureThumb src={shotUrl} label={t('mobile.preview.openTheScreenWhenYou')} onOpen={() => setShotOpen(true)} lazy={false} className="h-56 w-full" imgClassName="object-top" />
                  {shotOpen ? <PictureViewer pictures={[{ src: shotUrl, alt: t('mobile.preview.theScreenWhenYouPressed') }]} index={0} onClose={() => setShotOpen(false)} /> : null}
                  <div className="absolute inset-x-0 bottom-0 flex items-center gap-2 bg-background/85 px-2 py-1 text-[11px] text-muted-foreground">
                    <span className="flex-1">{t('shell.previewReport.pictureTaken')}</span>
                    <button type="button" onClick={dropShot} aria-label={t('shell.previewReport.leavePictureOut')}>
                      <X className="size-3" />
                    </button>
                  </div>
                </div>
              ) : (
                <Note className="flex items-center gap-1.5">
                  <Camera className="size-3.5" /> {t('mobile.preview.noPictureAddOneOf')}
                </Note>
              )}
            </div>
            <div className="grid gap-1.5">
              <div className="flex items-center gap-2">
                <Label>{t('shell.previewReport.files')}</Label>
                <Button size="sm" onClick={() => picker.current?.click()} disabled={files.length >= 4}>
                  <Paperclip className="size-3.5" /> {t('shell.previewReport.addFile')}
                </Button>
                <input ref={picker} type="file" multiple hidden accept={TYPES.join(',')} onChange={(e) => {
                  const picked = [...(e.target.files ?? [])].filter((f) => TYPES.includes(f.type))
                  setFiles((x) => [...x, ...picked].slice(0, 4))
                  e.target.value = ''
                }} />
              </div>
              {files.map((f, i) => (
                <p key={`${f.name}-${i}`} className="flex items-center gap-2 text-xs text-foreground">
                  <span className="min-w-0 flex-1 truncate">{f.name}</span>
                  <button type="button" onClick={() => setFiles((x) => x.filter((_, j) => j !== i))} aria-label={t('friends.group.remove', { name: f.name })}>
                    <X className="size-3" />
                  </button>
                </p>
              ))}
            </div>
            {signedOut ? (
              <div className="grid gap-1.5">
                <Label>{t('shell.previewReport.contactLabel')}</Label>
                <input
                  aria-label={t('shell.previewReport.contact')}
                  maxLength={120}
                  value={contact}
                  onChange={(e) => setContact(e.target.value)}
                  placeholder={t('shell.previewReport.contactPlaceholder')}
                  className="kryo-pill h-10 w-full border border-border bg-background px-3 text-sm text-foreground outline-none placeholder:text-muted-foreground focus:border-foreground"
                />
              </div>
            ) : null}
            <Note>
              {signedOut
                ? t('mobile.preview.sentSignedOut', { page, version: __APP_VERSION__ })
                : t('mobile.preview.sentWithIt', { page, version: __APP_VERSION__, username })}
            </Note>
            {error ? <p className="text-xs text-destructive" role="alert">{error}</p> : null}
            <Button variant="primary" size="lg" disabled={busy} onClick={() => void send()}>
              <Send className="size-3.5" /> {busy ? t('friends.inviteFriend.sending') : kind === 'bug' ? t('shell.previewReport.sendReport') : t('shell.previewReport.sendSuggestion')}
            </Button>
          </>
        )}
      </div>
    </div>
  )
}

function Yours({ token }: { token: string }) {
  const { t, language } = useI18n()
  const [reports, setReports] = useState<Report[] | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    request<{ reports: Report[] }>(`${API}/api/preview/reports`, { token })
      .then((r) => setReports(r.json.reports))
      .catch(() => setFailed(true))
  }, [token])
  if (failed) return <Note className="text-destructive">{t('shell.previewReport.couldNotLoad')}</Note>
  if (!reports) return <Busy label={t('chat.setup.loading')} />
  if (!reports.length) return <Note>{t('shell.previewReport.nothingSent')}</Note>
  return (
    <ul className="grid gap-3">
      {reports.map((r) => (
        <li key={r.id} className="kryo-radius grid gap-1.5 border border-border bg-card p-3">
          <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
            {r.kind === 'bug' ? <TriangleAlert className="size-3.5" /> : <Sparkles className="size-3.5" />}
            <span>{new Date(r.createdAt).toLocaleDateString(dateLocale(language))}</span>
            <span className="grow" />
            {r.paid && r.rewardKryos > 0 ? <span dir="auto" className="font-bold text-foreground">{t('shell.previewReport.reward', { kryos: r.rewardKryos })}</span> : null}
            <span className="kryo-pill border border-border px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider">{STATUS[r.status] ? t(STATUS[r.status]!) : r.status}</span>
          </div>
          <RichText text={r.what} className="line-clamp-3 text-sm text-foreground" />
          {r.staffNote ? (
            <div className="border-s-2 border-primary bg-secondary/40 px-2.5 py-1.5 text-xs">
              <span className="me-1 text-[10px] uppercase tracking-wider text-muted-foreground">{t('mobile.notify.group.staff')}</span>
              <RichText text={r.staffNote} className="text-foreground" />
            </div>
          ) : null}
        </li>
      ))}
    </ul>
  )
}
