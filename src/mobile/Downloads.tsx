import { useMemo, useState } from 'react'
import { Pause, Play, RotateCw, Trash2, X } from '@/ui/pixel-icons'
import { AsciiBar, Button, Caption } from '@/ui'
import { cn } from '@/lib/utils'
import { useDesign } from '@/lib/design'
import { Art } from '@/library/Art'
import { NameProgress } from '@/ui/NameProgress'
import { formatBytes, formatLeft } from '@/lib/downloads'
import type { Translator } from '@/i18n/core'
import { useApp } from '@/mobile/context'
import type { DownloadAction } from '@/mobile/link'
import { Note, Notice, PlayButton, Poster, Sheet, SheetRow } from '@/mobile/parts'
import type { DownloadStatus, PhoneDownload } from '@/mobile/types'
import { useLiveReceived } from '@/mobile/live-progress'
import { useT } from '@/i18n'

/** Message keys. */
const LABEL: Record<DownloadStatus, string> = {
  queued: 'mobile.downloads.waitingInLine',
  resolving: 'mobile.downloads.findingTheFile',
  downloading: 'bigpicture.screensaver.downloading',
  paused: 'downloads.preloads.paused',
  verifying: 'downloads.phase.checkingFile',
  extracting: 'bigpicture.screensaver.installing',
  installed: 'downloads.page.installed',
  failed: 'bigpicture.setup.failed',
  canceled: 'settings.runtimes.canceled',
}

/** Doing something on the PC right now. */
const WORKING = new Set<DownloadStatus>(['resolving', 'downloading', 'verifying', 'extracting'])
/** Neither finished nor stopped for good: still has something to do. */
const OPEN = new Set<DownloadStatus>(['queued', 'resolving', 'downloading', 'paused', 'verifying', 'extracting', 'failed'])

/** How many downloads still have something to do: the badge on the Library's Downloads switch. */
export function openCount(list: readonly PhoneDownload[]): number {
  return list.filter((d) => OPEN.has(d.status)).length
}

/** `received`: the bytes as they are now (useLiveReceived), not as last reported. */
function progress(d: PhoneDownload, received: number): number | null {
  if (d.status === 'installed') return 1
  if (d.status === 'extracting') return d.extractTotal ? Math.min(1, d.extracted / d.extractTotal) : null
  return d.total ? Math.min(1, received / d.total) : null
}

function detail(t: Translator['t'], d: PhoneDownload, received: number): string {
  if (d.status === 'downloading') {
    const parts = [d.total ? t('downloads.page.sizeOf', { received: formatBytes(received), total: formatBytes(d.total) }) : formatBytes(received)]
    if (d.speed) parts.push(`${formatBytes(d.speed)}/s`)
    if (d.speed && d.total) parts.push(formatLeft(t, (d.total - received) / d.speed))
    return parts.join(' - ')
  }
  if (d.status === 'paused' && d.total) return t('downloads.page.sizeOf', { received: formatBytes(received), total: formatBytes(d.total) })
  if (d.status === 'installed' && d.total) return formatBytes(d.total)
  return ''
}

function Row({ d, offline, pending, canPlay, playing, starting, onPlay, onStop, onAct, onCancel }: { d: PhoneDownload; offline: boolean; pending: boolean; canPlay: boolean; playing: boolean; starting: boolean; onPlay(): void; onStop(): void; onAct(a: DownloadAction): void; onCancel(): void }) {
  const t = useT()
  // A closed PC moves nothing, whatever it last said.
  const live = useLiveReceived(offline ? { ...d, speed: 0 } : d)
  const fraction = progress(d, live)
  const line = detail(t, d, live)
  const note = d.status === 'failed' ? d.error : d.notice
  const off = offline || pending
  // The new design draws the real progress into the game itself, as Desktop's
  // Downloads do: the cover thaws out of Permafrost's ice and the name fills in
  // with it, moving only while the PC is working on it (and this app is on
  // screen: the frost's clock stops when it is hidden). Classic keeps its bar.
  const shelf = useDesign() === 'shelf'
  const underway = WORKING.has(d.status) || d.status === 'paused' || d.status === 'queued'
  const moving = !offline && WORKING.has(d.status)
  const thaw = underway && fraction !== null ? fraction : undefined
  return (
    <li className="m-download kryo-radius grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2.5 border border-border bg-card p-3">
      <div className="flex gap-3">
        {d.cover !== undefined ? (
          shelf ? (
            <span className="m-download__art kryo-radius relative aspect-video w-20 shrink-0 self-start overflow-hidden">
              <Art src={d.cover} title={d.title} adult={!!d.nsfw} where="downloads" thaw={thaw} thawing={moving} className="block size-full object-cover" />
            </span>
          ) : (
            <Poster src={d.cover} title={d.title} nsfw={d.nsfw} ratio="aspect-video" className="w-20 shrink-0 self-start" />
          )
        ) : null}
        <div className="grid min-w-0 grow content-start gap-0.5">
          {shelf && thaw !== undefined ? (
            <NameProgress name={d.title} progress={thaw} moving={moving} maxChars={26} className="overflow-hidden text-sm font-semibold text-foreground" />
          ) : (
            <span className="truncate text-xs font-bold text-foreground">{d.title}</span>
          )}
          <span className={cn('text-[10px] uppercase tracking-wider', d.status === 'failed' ? 'text-destructive' : WORKING.has(d.status) ? 'm-working text-primary' : 'text-muted-foreground')}>{t(LABEL[d.status])}</span>
          {line ? <Caption className="normal-case tracking-normal">{line}</Caption> : null}
        </div>
      </div>
      {WORKING.has(d.status) || d.status === 'paused' || d.status === 'queued' ? <AsciiBar fraction={d.status === 'queued' ? 0 : fraction} cells={26} showPct={fraction !== null} className={d.status === 'paused' ? 'text-muted-foreground' : 'text-foreground'} /> : null}
      {note ? <Note>{note}</Note> : null}
      <div className="flex flex-wrap gap-2">
        {d.status === 'queued' || WORKING.has(d.status) ? (
          <Button size="sm" disabled={off || d.status === 'verifying' || d.status === 'extracting'} onClick={() => onAct('pause')}>
            <Pause className="size-3" />
            {t('downloads.preloads.pause')}
          </Button>
        ) : null}
        {d.status === 'paused' || d.status === 'failed' ? (
          <Button size="sm" variant="primary" disabled={off} onClick={() => onAct('resume')}>
            {d.status === 'failed' ? <RotateCw className="size-3" /> : <Play className="size-3" />}
            {d.status === 'failed' ? t('mobile.downloads.retry') : t('downloads.preloads.resume')}
          </Button>
        ) : null}
        {OPEN.has(d.status) ? (
          <Button size="sm" variant="danger" disabled={off || d.status === 'extracting'} onClick={onCancel}>
            <X className="size-3" />
            {t('common.cancel')}
          </Button>
        ) : (
          <Button size="sm" disabled={off} onClick={() => onAct('remove')}>
            <Trash2 className="size-3" />
            {t('library.sidebar.clear')}
          </Button>
        )}
        {d.status === 'installed' && canPlay ? <PlayButton running={playing} starting={starting} offline={offline} onPlay={onPlay} onStop={onStop} size="sm" /> : null}
      </div>
    </li>
  )
}

/** The PC's downloads: what is coming, and what finished, with pause, resume, cancel and clear. */
export function Downloads() {
  const t = useT()
  const { link } = useApp()
  const { snapshot, state, control, play, stop, starting } = link
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set())
  const [clearing, setClearing] = useState(false)
  const games = useMemo(() => new Set((snapshot?.games ?? []).map((g) => g.id)), [snapshot])
  const running = useMemo(() => new Set(snapshot?.running ?? []), [snapshot])
  const [asking, setAsking] = useState<PhoneDownload | null>(null)

  const { open, done } = useMemo(() => {
    const all = snapshot?.downloads ?? []
    const rank = (d: PhoneDownload) => (WORKING.has(d.status) ? 0 : d.status === 'queued' ? 1 : d.status === 'paused' ? 2 : 3)
    return {
      open: all.filter((d) => OPEN.has(d.status)).sort((a, b) => rank(a) - rank(b) || a.queueOrder - b.queueOrder),
      done: all.filter((d) => !OPEN.has(d.status)).sort((a, b) => b.addedAt - a.addedAt),
    }
  }, [snapshot])

  const act = async (d: PhoneDownload, action: DownloadAction) => {
    setPending((cur) => new Set(cur).add(d.id))
    await control(d.id, action)
    setPending((cur) => new Set([...cur].filter((id) => id !== d.id)))
  }

  const offline = state === 'offline'
  const clearAll = async () => {
    setClearing(true)
    for (const d of done) await control(d.id, 'remove')
    setClearing(false)
  }
  const speed = open.reduce((sum, d) => sum + (d.status === 'downloading' ? d.speed : 0), 0)
  const rows = (list: PhoneDownload[]) =>
    list.map((d) => (
      <Row
        key={d.id}
        d={d}
        offline={offline}
        pending={pending.has(d.id)}
        canPlay={!!d.gameId && games.has(d.gameId)}
        playing={!!d.gameId && running.has(d.gameId)}
        starting={!!d.gameId && starting.has(d.gameId)}
        onPlay={() => d.gameId && void play(d.gameId)}
        onStop={() => d.gameId && void stop(d.gameId)}
        onAct={(a) => void act(d, a)}
        onCancel={() => setAsking(d)}
      />
    ))

  return (
    <div className="grid gap-4">
      {!open.length && !done.length ? (
        <Notice title={t('downloads.page.none')} body={t('mobile.downloads.noneHow', { name: snapshot?.name || t('mobile.yourPc') })} />
      ) : null}
      {open.length ? (
        <section className="m-panel grid gap-2">
          <div className="flex items-baseline justify-between gap-2">
            <Caption className="font-bold text-foreground/80">{t('mobile.downloads.inProgressCount', { count: open.length })}</Caption>
            {speed ? <Caption>{formatBytes(speed)}/s</Caption> : null}
          </div>
          <ul className="grid grid-cols-[minmax(0,1fr)] gap-2">{rows(open)}</ul>
        </section>
      ) : null}
      {done.length ? (
        <section className="m-panel grid gap-2">
          <div className="flex items-center justify-between gap-2">
            <Caption className="font-bold text-foreground/80">{t('mobile.downloads.finishedCount', { count: done.length })}</Caption>
            <Button size="sm" disabled={offline || clearing} onClick={() => void clearAll()}>
              <Trash2 className="size-3" />
              {clearing ? t('mobile.downloads.clearing') : t('downloads.page.clearAll')}
            </Button>
          </div>
          <ul className="grid grid-cols-[minmax(0,1fr)] gap-2">{rows(done)}</ul>
        </section>
      ) : null}
      <Sheet open={!!asking} onClose={() => setAsking(null)} title={asking ? t('mobile.downloads.cancelTitle', { title: asking.title }) : t('common.cancel')}>
        <Note className="px-1 pb-2">{t('mobile.downloads.whatIsAlreadyDownloadedIs')}</Note>
        <SheetRow
          onClick={() => {
            const d = asking
            setAsking(null)
            if (d) void act(d, 'cancel')
          }}
        >
          {t('mobile.downloads.cancelTheDownload')}
        </SheetRow>
        <SheetRow active onClick={() => setAsking(null)}>
          {t('mobile.library.keepIt')}
        </SheetRow>
      </Sheet>
    </div>
  )
}
