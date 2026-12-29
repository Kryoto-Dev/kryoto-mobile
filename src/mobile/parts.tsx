import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { ArrowLeft, ArrowRight, ChevronRight, ExternalLink, Play, RotateCcw, Square } from '@/ui/pixel-icons'
import { AsciiBar, Busy as Cells, Button, Caption, IconButton, Label } from '@/ui'
import { cn } from '@/lib/utils'
import { useDesign } from '@/lib/design'
import { artTint, learnTint } from '@/lib/art'
import { Picture, TitleCard } from '@/ui/Picture'
import { NewDot } from '@/ui/NewDot'
import { useShowAdult } from '@/mobile/adult'
import { adultBlur } from '@/mobile/blur'
import { useT } from '@/i18n'

/** A card; `title` heads it. */
export function Block({ title, className, children }: { title?: string; className?: string; children: ReactNode }) {
  return (
    <section className={cn('m-block kryo-radius grid gap-3 border border-border bg-card p-4', className)}>
      {title ? <Label>{title}</Label> : null}
      {children}
    </section>
  )
}

/** A sentence under a control or in a card. `Caption` is for a few words: it draws in capitals. */
export function Note({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cn('text-xs leading-relaxed text-muted-foreground [overflow-wrap:anywhere]', className)}>{children}</p>
}

/**
 * A cover. Adult art is blurred unless the account (or a guest's switch in
 * Profile) shows it (adult.tsx), whatever state the picture is in.
 *
 * On the new design every in-between state is drawn: while it loads, the box
 * in the picture's own average colour when this phone has seen it (lib/art.ts),
 * Kryoto's busy cells a beat later (a cached cover never flashes them), then
 * the picture fades and unblurs in; one that does not load is its title, with
 * Try again where the cover is not itself inside a button (`retry`), and asks
 * again by itself when the connection comes back. Classic draws as it did.
 */
export function Poster({
  src,
  title,
  nsfw,
  ratio = 'aspect-[2/3]',
  className,
  retry = false,
  small = false,
}: {
  src: string | null
  title: string
  nsfw?: boolean
  ratio?: string
  className?: string
  retry?: boolean
  /** A list's thumbnail, a few cells wide: a missing cover's title in the smallest size (ui/Picture.tsx TitleCard). */
  small?: boolean
}) {
  const design = useDesign()
  // A picture that fails reads like no picture: the title, not an empty card.
  const [failed, setFailed] = useState<string | null>(null)
  const blur = !!nsfw && !useShowAdult()
  if (design === 'shelf') return <ShelfPoster src={src} title={title} blur={blur} ratio={ratio} className={className} retry={retry} small={small} />
  return (
    <div className={cn('kryo-radius relative w-full overflow-hidden border border-border bg-card', ratio, className)}>
      {src && src !== failed ? (
        <img src={src} alt="" loading="lazy" draggable={false} onError={() => setFailed(src)} className="size-full object-cover" {...adultBlur(blur)} />
      ) : (
        <span className="absolute inset-0 grid place-items-center p-2 text-center text-[10px] uppercase tracking-wider text-muted-foreground">{title}</span>
      )}
    </div>
  )
}

function ShelfPoster({ src, title, blur, ratio, className, retry, small }: { src: string | null; title: string; blur: boolean; ratio: string; className?: string; retry: boolean; small: boolean }) {
  const t = useT()
  const [attempt, setAttempt] = useState(0)
  // The state belongs to one address and attempt; a new one starts loading.
  // Not reset in an effect: a picture already in memory can finish loading
  // before the effect runs, and would then wait for a load that never comes.
  const key = `${src}#${attempt}`
  const [done, setDone] = useState<{ key: string; state: 'loaded' | 'failed' } | null>(null)
  const state: 'loading' | 'loaded' | 'failed' = !src ? 'failed' : done?.key === key ? done.state : 'loading'
  const settle = (next: 'loaded' | 'failed') => setDone({ key, state: next })
  // Back online: a cover that failed asks again by itself.
  useEffect(() => {
    if (state !== 'failed' || !src) return
    const again = () => setAttempt((n) => n + 1)
    window.addEventListener('online', again)
    return () => window.removeEventListener('online', again)
  }, [state, src])
  const tint = src ? artTint([src]) : undefined
  const missing = !src || state === 'failed'
  return (
    <div
      data-state={missing ? 'failed' : state}
      aria-busy={state === 'loading' || undefined}
      data-tint={tint && state === 'loading' ? '' : undefined}
      style={tint ? ({ '--ph': tint } as React.CSSProperties) : undefined}
      className={cn('m-poster k-pic kryo-radius relative w-full overflow-hidden border border-border bg-card', ratio, className)}
    >
      {src && !missing ? (
        <img
          key={attempt}
          src={src}
          alt=""
          loading="lazy"
          decoding="async"
          draggable={false}
          onLoad={() => {
            settle('loaded')
            learnTint(src)
          }}
          onError={() => settle('failed')}
          className={cn('size-full object-cover', state === 'loading' ? 'opacity-0' : 'kryo-fade')}
          {...adultBlur(blur)}
        />
      ) : null}
      {state === 'loading' && !missing ? (
        <span aria-hidden className="k-pic__cells absolute inset-0 grid place-items-center text-muted-foreground">
          <Cells className="size-4" />
        </span>
      ) : null}
      {missing ? (
        <span className={cn('k-pic__failed absolute inset-0 grid place-content-center justify-items-center gap-2 text-center', small ? 'p-0.5' : 'p-2')}>
          <TitleCard title={title} small={small} />
          {retry && src ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                setAttempt((n) => n + 1)
              }}
              className="k-btn k-btn--ghost k-btn--sm kryo-pill inline-flex items-center gap-1.5 px-3 text-xs text-foreground"
            >
              <RotateCcw className="size-3.5" aria-hidden />
              {t('common.tryAgain')}
            </button>
          ) : null}
        </span>
      ) : null}
    </div>
  )
}

/**
 * A picture that is not a game's cover: a profile banner or avatar, a
 * screenshot someone attached, a preview of what is about to be sent. On the
 * new design it is the shared Picture (ui/Picture.tsx): its box in place while
 * it loads, Kryoto's busy cells where the box is big enough (`cells`), a fade
 * in, and when it fails `fallback` (else "Did not load") with Try again where
 * it is not inside a button (`retry`). Classic draws the plain picture it did.
 *
 * `className` is the box on the new design; `imgClassName` the picture, which
 * on Classic is all there is.
 */
export function Pic({
  src,
  alt = '',
  className,
  imgClassName,
  fallback,
  retry = false,
  cells = true,
  lazy = false,
}: {
  src: string | null | undefined
  alt?: string
  className?: string
  imgClassName?: string
  fallback?: ReactNode
  retry?: boolean
  cells?: boolean
  lazy?: boolean
}) {
  const design = useDesign()
  if (design === 'shelf') {
    return <Picture src={src} alt={alt} className={className} imgClassName={imgClassName} fallback={fallback} retry={retry} cells={cells} lazy={lazy} />
  }
  return src ? <img src={src} alt={alt} loading={lazy ? 'lazy' : undefined} className={imgClassName} /> : <>{fallback}</>
}

/** A filter or choice pill: the white one is selected. */
export function Chip({ active, onClick, icon, children }: { active?: boolean; onClick: () => void; icon?: ReactNode; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        'm-chip kryo-pill h-8 shrink-0 whitespace-nowrap border px-3.5 text-[11px] font-bold uppercase tracking-wider transition-colors',
        icon && 'inline-flex items-center gap-1.5',
        active ? 'border-primary bg-primary text-primary-foreground' : 'border-border text-muted-foreground',
      )}
    >
      {icon}
      {children}
    </button>
  )
}

/**
 * A row that opens a page: here (a chevron), or on kryo.to in the browser
 * (`external`: the external-link mark, so leaving the app is never a surprise).
 * `badge` counts what waits there.
 */
/** `isNew`: Desktop's new-setting dot, on a row with a setting the player has not opened yet. */
export function LinkRow({ label, hint, onClick, external, badge, icon, isNew }: { label: ReactNode; hint?: ReactNode; onClick: () => void; external?: boolean; badge?: number; icon?: ReactNode; isNew?: boolean }) {
  const t = useT()
  return (
    <button type="button" onClick={onClick} className="m-row kryo-radius flex w-full items-center justify-between gap-3 border border-border bg-card px-4 py-3 text-start text-xs text-foreground">
      <span className="flex min-w-0 items-center gap-2.5">
        {icon ? <span className="shrink-0 text-muted-foreground [&>svg]:size-4">{icon}</span> : null}
        <span className="grid min-w-0 gap-0.5">
          <span className="[overflow-wrap:anywhere]">{label}</span>
          {hint ? <span className="text-[11px] leading-relaxed text-muted-foreground [overflow-wrap:anywhere]">{hint}</span> : null}
        </span>
      </span>
      <span className="flex shrink-0 items-center gap-2">
        {isNew ? <NewDot /> : null}
        {badge ? <CountBadge count={badge} label={t('mobile.parts.badgeNew', { badge })} /> : null}
        {external ? <ExternalLink aria-label={t('mobile.game.opensKryoTo')} className="size-4 text-muted-foreground" /> : <ChevronRight aria-hidden className="size-4 text-muted-foreground rtl:-scale-x-100" />}
      </span>
    </button>
  )
}

/** A count over a tab or a row: unread messages and notifications, downloads running. */
export function CountBadge({ count, label, className }: { count: number; label?: string; className?: string }) {
  return (
    <span aria-label={label} className={cn('kryo-pill grid h-4 min-w-4 place-items-center bg-destructive px-1 text-[9px] font-bold tabular-nums tracking-normal text-destructive-foreground', className)}>
      {count > 99 ? '99+' : count}
    </span>
  )
}

/** A horizontal strip that scrolls sideways without a visible bar. */
export function Strip({ children }: { children: ReactNode }) {
  return <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">{children}</div>
}

export function PageHeader({ title, onBack, right }: { title: string; onBack: () => void; right?: ReactNode }) {
  const t = useT()
  return (
    <>
      <TopInset />
      <header className="m-header sticky top-[var(--sat)] z-30 flex h-14 shrink-0 items-center gap-3 border-b border-border bg-background/85 px-3 backdrop-blur-md">
        <IconButton label={t('bigpicture.back')} onClick={onBack}>
          <ArrowLeft className="size-4 rtl:-scale-x-100" />
        </IconButton>
        <h1 className="m-header__title min-w-0 grow truncate text-xs font-bold uppercase tracking-[0.2em] text-foreground">{title}</h1>
        {right}
      </header>
    </>
  )
}

/** Sits under the status bar, above a tab's own header; the page scrolls beneath the bar. */
export function TopInset() {
  return <div className="h-[var(--sat)] shrink-0" />
}

export function Busy({ label }: { label?: string }) {
  return (
    <div className="grid justify-items-center gap-2 py-10">
      <AsciiBar fraction={null} cells={16} showPct={false} className="text-muted-foreground" />
      {label ? <Caption>{label}</Caption> : null}
    </div>
  )
}

/**
 * An error or an empty list, with a way to try again. `icon` heads it on the
 * new design (a disc with the icon, as its empty states draw); Classic has none.
 */
export function Notice({ title, body, retry, icon, children }: { title: string; body?: string; retry?: () => void; icon?: ReactNode; children?: ReactNode }) {
  const t = useT()
  const design = useDesign()
  return (
    <div role="status" className="m-notice grid justify-items-center gap-3 px-6 py-10 text-center">
      {icon && design === 'shelf' ? (
        <span aria-hidden className="m-notice__icon grid place-items-center">
          {icon}
        </span>
      ) : null}
      <p className="m-notice__title text-sm font-bold text-foreground">{title}</p>
      {body ? <Note className="max-w-xs">{body}</Note> : null}
      {retry || children ? (
        <div className="flex flex-wrap justify-center gap-2">
          {retry ? (
            <Button onClick={retry}>
              {design === 'shelf' ? <RotateCcw className="size-3.5" aria-hidden /> : null}
              {design === 'shelf' ? t('common.tryAgain') : t('mobile.downloads.retry')}
            </Button>
          ) : null}
          {children}
        </div>
      ) : null}
    </div>
  )
}

/** What is open over the page, newest last: Back closes only the newest. */
const layers: { close: () => void; popped: boolean }[] = []
/** History entries left by layers closed from the screen, and the turn that takes them back. */
let owed = 0
let settling = 0
let settlePending = false
/** Pops that are that taking back, not Back being pressed. */
let ownPops = 0
/** Pops of pages App takes off itself (`goBackBy`): a tab, a notification, the sign-in. */
let pagePops = 0
/** What waits for that taking back to land (`afterBackSettles`). */
let waiting: (() => void)[] = []

const settled = () => !settlePending && !ownPops && !pagePops
function runWaiting() {
  if (!settled() || !waiting.length) return
  const now = waiting
  waiting = []
  now.forEach((run) => run())
}

window.addEventListener('popstate', () => {
  if (ownPops) {
    ownPops -= 1
    // A turn on: App's own popstate reads this entry first, then the new one goes on top.
    if (settled()) window.setTimeout(runWaiting, 0)
    return
  }
  if (pagePops) {
    pagePops -= 1
    if (settled()) window.setTimeout(runWaiting, 0)
  }
  const top = layers.at(-1)
  if (!top) return
  top.popped = true
  top.close()
})

/**
 * Android's Back closes what is open over a page, not the page: while `open`,
 * it holds a history entry of its own (`history.back()` is Back, see App.tsx).
 * `history.back()` runs later, so a layer closing is settled a turn on: one
 * opening in that same moment (Save, then Add to a collection) takes over its
 * entry instead of being closed by it. `depth` holds a fresh entry each time it changes.
 */
export function useBackCloses(open: boolean, onClose: () => void, depth = 0) {
  const close = useRef(onClose)
  close.current = onClose
  useEffect(() => (open ? holdBack(() => close.current()) : undefined), [open, depth])
}

/**
 * `useBackCloses` outside React's turn: the entry is held the moment this is
 * called, not after the next render. Returns how to let it go.
 */
export function holdBack(onClose: () => void): () => void {
  if (owed) owed -= 1
  else afterBackSettles(() => history.pushState(history.state, ''))
  const layer = { close: onClose, popped: false }
  layers.push(layer)
  return () => {
    layers.splice(layers.indexOf(layer), 1)
    if (layer.popped) return
    owed += 1
    window.clearTimeout(settling)
    settlePending = true
    settling = window.setTimeout(() => {
      settlePending = false
      const entries = owed
      owed = 0
      if (!entries) return runWaiting()
      ownPops += 1
      history.go(-entries)
    }, 0)
  }
}

/**
 * Runs `push` now, or, while a closed layer's entries or App's pages
 * (`goBackBy`) are being taken back, once they are: an entry pushed in
 * between is the one `history.go` lands past, and the page it holds closes at
 * once (a game opened as the new-look message went, CI on Linux). Every
 * `history.pushState` goes through this.
 */
export function afterBackSettles(push: () => void) {
  if (settled()) push()
  else waiting.push(push)
}

/**
 * `history.go(-entries)` for pages App takes off itself (a tab, a notification,
 * Message from a game's Players, the sign-in once done): what is pushed before
 * it lands waits for it (`afterBackSettles`), or the go lands past the new
 * page and closes it.
 */
export function goBackBy(entries: number) {
  if (entries <= 0) return
  pagePops += 1
  history.go(-entries)
}

/**
 * A sheet from the bottom edge; the dimmed area closes it. It is drawn on the
 * page itself, not inside the screen that opened it, so it covers the tab bar.
 */
export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const t = useT()
  useBackCloses(open, onClose)
  if (!open) return null
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={title} className="fixed inset-0 z-50 flex flex-col justify-end">
      <button type="button" aria-label={t('chat.pane.close')} className="m-backdrop k-scrim absolute inset-0 bg-black/55 backdrop-blur-sm" onClick={onClose} />
      <div className="m-sheet relative max-h-[85svh] overflow-y-auto border-t border-border bg-popover px-4 pb-[calc(var(--sab)+1rem)] pt-4">
        <Caption className="m-sheet__title mb-2 block font-bold text-foreground/80">{title}</Caption>
        <div className="grid gap-1">{children}</div>
      </div>
    </div>,
    document.body,
  )
}

export function SheetRow({ active, danger, onClick, children }: { active?: boolean; danger?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      data-active={active || undefined}
      className={cn('m-sheet-row kryo-pill flex min-h-11 items-center justify-between gap-3 px-4 py-1.5 text-start text-xs uppercase tracking-wider', active ? 'bg-primary text-primary-foreground' : danger ? 'text-destructive' : 'text-foreground')}
    >
      {children}
    </button>
  )
}

/**
 * Calls `onSeen` whenever the sentinel scrolls into view, and again after the
 * list has grown (`at`) while it is still in view. An observer only speaks when
 * the sentinel crosses the edge: when the player is already at the bottom as
 * the next cards land (a slow frame, a fling), it never left, so Browse stopped
 * one page short of the end (49 Rhythm games, 48 shown) until they scrolled up
 * and back. A new observer says where the sentinel is now.
 */
export function Sentinel({ onSeen, disabled, at }: { onSeen: () => void; disabled?: boolean; at?: number }) {
  const ref = useRef<HTMLDivElement | null>(null)
  const latest = useRef(onSeen)
  latest.current = onSeen
  useEffect(() => {
    const el = ref.current
    if (!el || disabled) return
    const io = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && latest.current(), { rootMargin: '600px' })
    io.observe(el)
    return () => io.disconnect()
  }, [disabled, at])
  return <div ref={ref} className="h-px" />
}

/** Play, or Stop while it runs. */
export function PlayButton({ running, starting, offline, onPlay, onStop, size }: { running: boolean; starting: boolean; offline: boolean; onPlay(): void; onStop(): void; size?: 'sm' | 'md' | 'lg' }) {
  const t = useT()
  if (running) {
    return (
      <Button size={size} variant="danger" disabled={offline} onClick={onStop}>
        <Square className="size-3" />
        {t('game.menu.stop')}
      </Button>
    )
  }
  return (
    <Button size={size} variant="primary" disabled={offline || starting} onClick={onPlay}>
      <Play className="size-3" />
      {starting ? t('mobile.parts.starting') : t('game.menu.play')}
    </Button>
  )
}

export type ToastMessage = { text: string; undo?: () => unknown; open?: () => void }

/** The toast, with its Undo; when it names a setting, a tap on the text opens it. */
export function Toast({ message, onDone }: { message: ToastMessage | null; onDone: () => void }) {
  const t = useT()
  if (!message) return null
  const { text, undo, open } = message
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(var(--sab)+5rem)] z-[60] grid justify-items-center px-4">
      <div className="m-toast kryo-pop kryo-radius pointer-events-auto flex max-w-sm items-stretch overflow-hidden border border-border bg-popover text-xs text-foreground shadow-2xl shadow-black/60" role="status">
        {open ? (
          <button type="button" className="min-w-0 px-4 py-2.5 text-start [overflow-wrap:anywhere] active:bg-secondary" onClick={() => { onDone(); open() }}>
            {text}
            <ArrowRight aria-hidden className="ms-1 inline size-3 align-[-2px] rtl:-scale-x-100 opacity-60" />
          </button>
        ) : (
          <p className="min-w-0 px-4 py-2.5 text-center [overflow-wrap:anywhere]">{text}</p>
        )}
        {undo ? (
          <button
            type="button"
            className="shrink-0 border-l border-border px-4 text-[10px] font-bold uppercase tracking-wider active:bg-secondary"
            onClick={() => {
              onDone()
              void Promise.resolve().then(undo).catch(() => {})
            }}
          >
            {t('common.undo')}
          </button>
        ) : null}
      </div>
    </div>
  )
}
