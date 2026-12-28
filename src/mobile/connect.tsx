import { useEffect, useId, useState, useSyncExternalStore } from 'react'
import { ChevronDown, ShieldCheck } from '@/ui/pixel-icons'
import { Button, Tag } from '@/ui'
import { IS_PREVIEW_BUILD } from '@/lib/endpoint'
import { cn } from '@/lib/utils'
import { Note } from '@/mobile/parts'
import { store, type Connect } from '@/mobile/storage'
import { useT } from '@/i18n'

/*
 * "How Kryoto connects" (kryoto-node docs/CONNECTING.md), in the same words as
 * Kryoto Desktop and the Minecraft launcher: Automatic (Kryoto Nodes first,
 * then Kryoto's servers) or Only Kryoto's servers. Asked once on the first
 * start, between the opening and Welcome's Sign in, and kept in Settings >
 * This phone. On this phone the nodes bring only app updates when GitHub does
 * not answer (platform.ts, update_nodes.rs); Only Kryoto's servers turns that
 * off on both sides.
 */

const subscribe = (changed: () => void) => {
  window.addEventListener('mobile-preferences', changed)
  return () => window.removeEventListener('mobile-preferences', changed)
}

/** The choice, kept up to date when it changes anywhere in the app. */
export function useConnect(): Connect {
  return useSyncExternalStore(subscribe, store.connect)
}

/** The setting is new to this install and was not opened yet (the dot in Profile and Settings). */
export function useConnectNew(): boolean {
  return useSyncExternalStore(subscribe, store.connectNew)
}

const CHOICES: { value: Connect; title: string; says: string }[] = [
  { value: 'auto', title: 'connect.auto', says: 'connect.autoSays' },
  { value: 'kryoto', title: 'connect.kryoto', says: 'connect.kryotoSays' },
]

/** The two choices, Automatic first and recommended. */
export function ConnectChoice({ value, onChange }: { value: Connect; onChange: (next: Connect) => void }) {
  const t = useT()
  return (
    <div role="radiogroup" aria-label={t('connect.title')} className="grid gap-2">
      {CHOICES.map((c, i) => {
        const on = value === c.value
        return (
          <button
            key={c.value}
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={on ? 0 : -1}
            onClick={() => onChange(c.value)}
            onKeyDown={(e) => {
              if (!['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight'].includes(e.key)) return
              e.preventDefault()
              const next = CHOICES[(i + 1) % CHOICES.length]
              if (!next) return
              onChange(next.value)
              e.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="radio"]').item(CHOICES.indexOf(next))?.focus()
            }}
            className={cn('m-row kryo-radius grid gap-1.5 border bg-card px-4 py-3 text-start', on ? 'border-primary' : 'border-border')}
          >
            <span className="flex items-center gap-2.5">
              <span aria-hidden className={cn('kryo-pill grid size-4 shrink-0 place-items-center border', on ? 'border-primary' : 'border-muted-foreground/60')}>
                {on ? <span className="kryo-pill size-2 bg-primary" /> : null}
              </span>
              <span className="text-xs font-bold uppercase tracking-wider text-foreground">{t(c.title)}</span>
              {c.value === 'auto' ? <Tag tone="primary">{t('connect.recommended')}</Tag> : null}
            </span>
            <span className="text-[11px] leading-relaxed text-muted-foreground [overflow-wrap:anywhere]">{t(c.says)}</span>
          </button>
        )
      })}
    </div>
  )
}

const SAFE = ['connect.safe.encrypted', 'connect.safe.signed', 'connect.safe.cannot', 'connect.safe.worst'] as const

/** "How is it safe?": four plain lines, opened in place. */
export function SafeExplainer() {
  const t = useT()
  const [open, setOpen] = useState(false)
  const id = useId()
  return (
    <div className="grid gap-2">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((o) => !o)}
        className="flex w-fit items-center gap-1.5 text-xs font-bold text-primary underline underline-offset-2"
      >
        {t('connect.safe.title')}
        <ChevronDown aria-hidden className={cn('size-3 transition-transform', open && 'rotate-180')} />
      </button>
      {open ? (
        <ul id={id} className="kryo-in grid gap-1.5">
          {SAFE.map((key) => (
            <li key={key} className="flex items-start gap-2 text-xs leading-relaxed text-muted-foreground">
              <ShieldCheck aria-hidden className="mt-0.5 size-3.5 shrink-0 text-primary" />
              <span className="[overflow-wrap:anywhere]">{t(key)}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}

/** The first start's one screen: the choice, then Welcome's Sign in and Continue as a guest. */
export function ConnectFirstStart({ onDone }: { onDone: () => void }) {
  const t = useT()
  const [choice, setChoice] = useState<Connect>('auto')
  return (
    // The words scroll on a short screen; Continue stays in view under them.
    <section aria-labelledby="connect-first-title" className="m-block kryo-radius flex max-h-[calc(100svh-var(--sab)-9rem)] w-full max-w-sm flex-col gap-3 border border-border bg-background p-4">
      <div className="grid min-h-0 gap-3 overflow-y-auto">
        <h2 id="connect-first-title" className="k-eyebrow text-xs uppercase tracking-[0.25em] text-primary">
          {t('connect.title')}
        </h2>
        <Note>{t('connect.intro')}</Note>
        <ConnectChoice value={choice} onChange={setChoice} />
        <SafeExplainer />
        <Note>{t('connect.later')}</Note>
      </div>
      <Button
        variant="primary"
        size="lg"
        onClick={() => {
          store.setConnect(choice)
          onDone()
        }}
      >
        {t('boot.continue')}
      </Button>
    </section>
  )
}

/** Settings > This phone > How Kryoto connects. Opening it takes the new-setting dot away. */
export function ConnectSettings() {
  const t = useT()
  const value = useConnect()
  useEffect(() => store.setConnectSeen(), [])
  return (
    <div className="grid gap-4">
      <Note>{t('connect.intro')}</Note>
      <ConnectChoice value={value} onChange={store.setConnect} />
      <SafeExplainer />
      {/* Kryoto Mobile Preview updates from its own release only. */}
      {IS_PREVIEW_BUILD ? null : <Note>{t('mobile.settings.nodesHint')}</Note>}
    </div>
  )
}
