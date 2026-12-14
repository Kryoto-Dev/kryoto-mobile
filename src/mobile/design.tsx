import { useEffect, useState, useSyncExternalStore } from 'react'
import { Button, Section, Segmented } from '@/ui'
import { cn } from '@/lib/utils'
import { API, type Me } from '@/mobile/auth'
import { hasTextZoom, setTextZoom } from '@/mobile/bars'
import { useApp } from '@/mobile/context'
import { request } from '@/mobile/net'
import { Note, Sheet } from '@/mobile/parts'

/**
 * The design the phone draws and Shelf's four options, the same five settings
 * kryo.to keeps on the account (design-handoff/shelf-mono/CONTRACT.md):
 *
 * - Design: `shelf` (the default, "New") or `classic`, how Kryoto looked before.
 * - Text size: 90, 100, 112 or 125 percent, in both designs, on top of the
 *   phone's own font size (Android's font scale): the WebView's text zoom is
 *   the two multiplied (MainActivity.kt `textZoom`).
 * - Density, Contrast, Transparency: Shelf only.
 *
 * One copy on the phone, under kryo.to's own storage keys: signed in, the
 * account's choice wins and is mirrored here (`followAccount`), so the next
 * start's first frame already has it (public/look-init.js stamps <html> before
 * anything is drawn); a choice made here applies at once and is saved to the
 * account in the background, and goes back if that fails. Signed out it stays
 * on this phone. A linked PC's look (PhoneLook) only fills in what neither the
 * account nor this phone has chosen.
 */
export type Design = 'shelf' | 'classic'
export type TextSize = 90 | 100 | 112 | 125
export type Density = 'comfortable' | 'compact'
export type Contrast = 'standard' | 'more'
export type Transparency = 'glass' | 'solid'
export type LookPrefs = { design: Design; textSize: TextSize; density: Density; contrast: Contrast; transparency: Transparency }
type Key = keyof LookPrefs

export const LOOK_DEFAULTS: LookPrefs = { design: 'shelf', textSize: 100, density: 'comfortable', contrast: 'standard', transparency: 'glass' }
export const TEXT_SIZES: readonly TextSize[] = [90, 100, 112, 125]

const VALUES: { [K in Key]: readonly LookPrefs[K][] } = {
  design: ['shelf', 'classic'],
  textSize: TEXT_SIZES,
  density: ['comfortable', 'compact'],
  contrast: ['standard', 'more'],
  transparency: ['glass', 'solid'],
}
const KEYS = Object.keys(VALUES) as Key[]

/** kryo.to's localStorage keys (its lib/design.ts, lib/look.ts); public/look-init.js reads the same. */
const STORAGE: Record<Key, string> = {
  design: 'kryo-design',
  textSize: 'kryo-text-size',
  density: 'kryo-density',
  contrast: 'kryo-contrast',
  transparency: 'kryo-transparency',
}
/** `/api/auth/me` names them so. */
const ME_KEY: Record<Key, keyof Me> = {
  design: 'appearanceDesign',
  textSize: 'appearanceTextSize',
  density: 'appearanceDensity',
  contrast: 'appearanceContrast',
  transparency: 'appearanceTransparency',
}

function valueOf<K extends Key>(key: K, raw: unknown): LookPrefs[K] | null {
  const v = key === 'textSize' && typeof raw === 'string' ? Number(raw) : raw
  return (VALUES[key] as readonly unknown[]).includes(v) ? (v as LookPrefs[K]) : null
}

function readLocal(): Partial<LookPrefs> {
  const out: Partial<LookPrefs> = {}
  try {
    for (const key of KEYS) {
      const v = valueOf(key, localStorage.getItem(STORAGE[key]))
      if (v !== null) (out as Record<Key, unknown>)[key] = v
    }
  } catch {
    /* storage blocked: defaults */
  }
  return out
}

function writeLocal(key: Key, value: LookPrefs[Key] | null) {
  try {
    if (value === null) localStorage.removeItem(STORAGE[key])
    else localStorage.setItem(STORAGE[key], String(value))
  } catch {
    /* storage blocked: lasts until the app closes */
  }
}

let token: string | null = null
let mine: Partial<LookPrefs> = readLocal()
let fromPc: Partial<LookPrefs> = {}
/** Classic line icons, as the linked PC draws them (Classic only: Shelf always draws them). */
let pcClassicIcons = false
/** Saves on their way to the account: an older copy of the account does not undo them meanwhile. */
const saving = new Set<Key>()
const listeners = new Set<() => void>()

function current(): LookPrefs {
  const out = { ...LOOK_DEFAULTS }
  for (const key of KEYS) (out as Record<Key, unknown>)[key] = mine[key] ?? fromPc[key] ?? LOOK_DEFAULTS[key]
  return out
}
let snapshot = current()

/**
 * Stamp <html> as kryo.to does (`data-design` always; an option only when it
 * is not its default) and size the text. Shelf draws Classic's line icons;
 * Classic keeps the icons the PC's look says (look.ts `classicIcons`).
 */
function stamp() {
  const next = current()
  const html = document.documentElement
  html.dataset.design = next.design
  if (next.design === 'shelf' || pcClassicIcons) html.dataset.icons = 'classic'
  else delete html.dataset.icons
  for (const key of ['density', 'contrast', 'transparency'] as const) {
    if (next[key] !== LOOK_DEFAULTS[key]) html.dataset[key] = next[key]
    else delete html.dataset[key]
  }
  if (next.textSize !== 100) html.dataset.textSize = String(next.textSize)
  else delete html.dataset.textSize
  // On the phone the text grows inside the WebView (Android's font scale times
  // this); in a browser (pnpm dev) shelf.css zooms the page instead.
  if (hasTextZoom()) {
    html.dataset.textNative = ''
    if (snapshot.textSize !== next.textSize || !stamped) setTextZoom(next.textSize)
  }
  stamped = true
  if (JSON.stringify(next) !== JSON.stringify(snapshot)) {
    snapshot = next
    listeners.forEach((fn) => fn())
  }
}
let stamped = false
if (typeof document !== 'undefined') stamp()

/** The linked PC's design and options (look.ts), for what nobody chose here. */
export function followPc(look: { design?: string | null; density?: string | null; contrast?: string | null; transparency?: string | null; classicIcons?: boolean } | null) {
  pcClassicIcons = look?.classicIcons === true
  const next: Partial<LookPrefs> = {}
  for (const key of ['design', 'density', 'contrast', 'transparency'] as const) {
    const v = valueOf(key, look?.[key])
    if (v !== null) (next as Record<Key, unknown>)[key] = v
  }
  fromPc = next
  stamp()
}

/**
 * Follow who is signed in (App calls it whenever the account changes). The
 * account's choices win and are kept on the phone; one it never made (null)
 * leaves the phone's own. Signed out, the phone keeps what it has.
 */
export function followAccount(signedIn: string | null, me: Me | null) {
  token = signedIn
  if (signedIn && me) {
    for (const key of KEYS) {
      if (saving.has(key)) continue
      const v = valueOf(key, me[ME_KEY[key]])
      if (v === null || v === mine[key]) continue
      ;(mine as Record<Key, unknown>)[key] = v
      writeLocal(key, v)
    }
  }
  stamp()
}

/** The words a failed save leaves (kryo.to's). */
export const NOT_SAVED = 'Changed here, but not saved to your account. Try again.'

/**
 * Change the design or an option: shown at once, kept on this phone, and,
 * signed in, saved to the account so kryo.to and every other app follow. A
 * refused save puts it back and throws.
 */
export async function chooseLook(patch: Partial<LookPrefs>): Promise<void> {
  const before: Partial<LookPrefs> = {}
  const keys = KEYS.filter((k) => patch[k] !== undefined)
  for (const key of keys) {
    ;(before as Record<Key, unknown>)[key] = mine[key]
    ;(mine as Record<Key, unknown>)[key] = patch[key]
    writeLocal(key, patch[key] ?? null)
  }
  stamp()
  if (!token || !keys.length) return
  keys.forEach((k) => saving.add(k))
  try {
    await request(`${API}/api/account/appearance`, { method: 'PATCH', token, body: patch })
  } catch (e) {
    for (const key of keys) {
      ;(mine as Record<Key, unknown>)[key] = before[key]
      writeLocal(key, before[key] ?? null)
    }
    stamp()
    throw e
  } finally {
    keys.forEach((k) => saving.delete(k))
  }
}

function subscribe(fn: () => void) {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}

/** The design and options as the phone draws them now. */
export function useLook(): LookPrefs {
  return useSyncExternalStore(subscribe, () => snapshot)
}

const TEXT_LABEL: Record<TextSize, string> = { 90: '90%', 100: '100%', 112: '112%', 125: '125%' }

/**
 * Design, Text size, Density, Contrast and Transparency (Settings >
 * Appearance), as kryo.to's Appearance shows them: each applies at once, with
 * a small preview drawn with the live look, and saves by itself.
 */
export function LookOptions() {
  const { signedIn, toast, fail, reloadMe } = useApp()
  const look = useLook()
  const shelfOnly = look.design === 'classic' ? ' (New design only)' : ''
  const pick = (patch: Partial<LookPrefs>) => {
    void chooseLook(patch)
      .then(() => (signedIn ? reloadMe().catch(() => {}) : undefined))
      .catch((e: unknown) => {
        void fail(e)
        toast(NOT_SAVED)
      })
  }
  return (
    <>
      <Section title="Design" anchor="design">
        <Segmented
          label="Design"
          value={look.design}
          options={[
            { value: 'shelf', label: 'New' },
            { value: 'classic', label: 'Classic' },
          ]}
          onChange={(design) => pick({ design })}
        />
        <Note>
          {look.design === 'shelf' ? 'The new Kryoto look. Default.' : 'Classic: how Kryoto looked before.'}{' '}
          {signedIn ? 'Follows your kryo.to account to every app.' : 'Kept on this phone until you sign in.'}
        </Note>
        <LookPreview />
      </Section>
      <Section title="Text size" anchor="text-size" hint="Larger or smaller words everywhere in the app, on top of your phone's own font size.">
        <Segmented label="Text size" value={String(look.textSize)} options={TEXT_SIZES.map((s) => ({ value: String(s), label: TEXT_LABEL[s] }))} onChange={(v) => pick({ textSize: Number(v) as TextSize })} />
      </Section>
      <Section title={`Density${shelfOnly}`} anchor="density" hint="Compact fits more on the screen: tighter spacing and smaller cards. Buttons stay as easy to press.">
        <Segmented
          label="Density"
          value={look.density}
          options={[
            { value: 'comfortable', label: 'Comfortable' },
            { value: 'compact', label: 'Compact' },
          ]}
          onChange={(density) => pick({ density })}
        />
      </Section>
      <Section title={`Contrast${shelfOnly}`} anchor="contrast" hint="More makes edges, secondary words and the focus ring stronger.">
        <Segmented
          label="Contrast"
          value={look.contrast}
          options={[
            { value: 'standard', label: 'Standard' },
            { value: 'more', label: 'More' },
          ]}
          onChange={(contrast) => pick({ contrast })}
        />
      </Section>
      <Section title={`Transparency${shelfOnly}`} anchor="transparency" hint="Glass frosts the tab bar, headers and sheets over what is behind them. Solid draws them opaque.">
        <Segmented
          label="Transparency"
          value={look.transparency}
          options={[
            { value: 'glass', label: 'Glass' },
            { value: 'solid', label: 'Solid' },
          ]}
          onChange={(transparency) => pick({ transparency })}
        />
      </Section>
    </>
  )
}

/**
 * The look as chosen, drawn with the live variables: two cards under the
 * frosted tab bar. It follows every option, and the theme, palette and corners.
 */
function LookPreview() {
  return (
    <div aria-hidden className="k-look-preview kryo-radius relative h-40 w-full overflow-hidden border border-border bg-background">
      <div className="absolute inset-x-3 top-3 grid grid-cols-2 gap-3">
        {[0, 1].map((i) => (
          <div key={i} className="k-card kryo-radius grid gap-1.5 border border-border bg-card p-2.5">
            <span className={cn('k-look-art kryo-radius block h-10', i ? 'k-look-art--b' : 'k-look-art--a')} />
            <span className="kryo-pill block h-2 w-3/4 bg-foreground/80" />
            <span className="kryo-pill block h-2 w-1/2 bg-muted-foreground/70" />
          </div>
        ))}
      </div>
      <div className="m-tabbar k-dock kryo-pill absolute inset-x-6 bottom-3 flex h-10 items-center justify-around border border-border px-3">
        <span className="kryo-pill block h-6 w-14 bg-primary" />
        <span className="kryo-pill block h-2 w-8 bg-muted-foreground/70" />
        <span className="kryo-pill block h-2 w-8 bg-muted-foreground/70" />
        <span className="kryo-pill block h-2 w-8 bg-muted-foreground/70" />
      </div>
    </div>
  )
}

/** Shown once on this phone, as kryo.to keeps it once per browser. */
const NOTICE_KEY = 'kryo:notice:design-shelf'

function noticeSeen(): boolean {
  try {
    return localStorage.getItem(NOTICE_KEY) !== null
  } catch {
    return true
  }
}

/**
 * "Kryoto has a new look", in kryo.to's words, once on this phone: to someone
 * signed in on the new look whose account has not chosen a design yet. Either
 * answer is saved to the account, so no other device asks again. Never over
 * another sheet, and never on Classic.
 */
export function DesignNotice({ ready, me }: { ready: boolean; me: Me | null }) {
  const { toast, fail } = useApp()
  const look = useLook()
  const [open, setOpen] = useState(false)
  const due = ready && !!me && me.appearanceDesign == null && look.design === 'shelf'
  useEffect(() => {
    if (!due || noticeSeen()) return
    const t = window.setTimeout(() => {
      if (!document.querySelector('[role="dialog"]')) setOpen(true)
    }, 1500)
    return () => window.clearTimeout(t)
  }, [due])
  const close = (design?: Design) => {
    try {
      localStorage.setItem(NOTICE_KEY, '1')
    } catch {
      /* asked again next start */
    }
    setOpen(false)
    if (design)
      void chooseLook({ design }).catch((e: unknown) => {
        void fail(e)
        toast(NOT_SAVED)
      })
  }
  return (
    <Sheet open={open} onClose={() => close()} title="Kryoto has a new look">
      <div className="grid gap-3 px-1 pb-1">
        <Note>The new Kryoto look. Default. Classic: how Kryoto looked before. You can change it any time in Settings, Appearance.</Note>
        <div className="grid grid-cols-2 gap-2">
          <Button onClick={() => close('classic')}>Use Classic</Button>
          <Button variant="primary" onClick={() => close('shelf')}>
            Keep the new look
          </Button>
        </div>
      </div>
    </Sheet>
  )
}
