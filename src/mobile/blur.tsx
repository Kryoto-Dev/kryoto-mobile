import { useState, type CSSProperties, type ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { Busy as Cells } from '@/ui'
import { useDesign } from '@/lib/design'
import { ArrivingCover } from '@/ui/ArrivingCover'
import { PixelBar } from '@/ui/pixel-scene'
import { useShowAdult } from '@/mobile/adult'
import { siteUrl } from '@/mobile/auth'

/**
 * Every blur Kryoto Mobile draws over art, with kryo.to's own numbers, so a
 * cover reads on the phone as it does on the site. Nothing else in the app
 * blurs a picture: Poster, the screenshots, the coming-soon cards and page
 * all come here.
 */

const clamp01 = (v: number) => Math.min(Math.max(v, 0), 1)

/**
 * Adult art: kryo.to's `.kryo-canvas-cover[data-nsfw='true']` (app/globals.css),
 * 16px, scaled 1.12 so the soft edge the blur makes falls outside the clip.
 * The NSFW label beside it is the card's own.
 */
const ADULT = { blur: 16, scale: 1.12 } as const

/**
 * Props for an <img> that may be adult art; nothing when `on` is false. Merge
 * `style` when the image has its own. `data-blur` keeps motion.css's focus-in
 * off it, which would animate the scale away and show the edge.
 */
export function adultBlur(on: boolean): { 'data-blur'?: 'adult'; style?: CSSProperties } {
  if (!on) return {}
  return { 'data-blur': 'adult', style: { filter: `blur(${ADULT.blur}px)`, transform: `scale(${ADULT.scale})` } }
}

/** The same, as the classes the shared pictures take (ui/Picture.tsx `blur`). */
export const ADULT_BLUR = 'blur-[16px] scale-[1.12]'

const ADULT_REVEAL = 0.12

/**
 * A game still arriving, as kryo.to's upload cards and coming-soon page draw
 * it (components/arriving-art.tsx): what is here is the cover, what is not is
 * the same cover in plain blocks without its colour, coming into focus along
 * one diagonal line (ui/ArrivingCover.tsx).
 *
 * Adult art for a reader who blurs it: the blocks hold no trace of it, it stays
 * blurred underneath, and it never comes further than kryo.to's upload cards
 * let it (lib/upload-slot.ts `artRevealOf`).
 *
 * No art, or art that does not load: `title` in the box (the name as far as
 * it has arrived, never more), not an empty or pulsing card. On the new
 * design the box holds Kryoto's busy cells while the art is on its way.
 */
export function RevealArt({ cover, reveal, className, label, title, nsfw }: { cover: string | null | undefined; reveal: number; nsfw?: boolean; className?: string; label?: string; title?: ReactNode }) {
  const fogged = !useShowAdult() && !!nsfw
  const r = fogged ? Math.min(clamp01(reveal), ADULT_REVEAL) : clamp01(reveal)
  const src = siteUrl(cover?.trim() || null)
  const shelf = useDesign() === 'shelf'
  const [state, setState] = useState<{ src: string; ok: boolean } | null>(null)
  const known = state && state.src === src ? state.ok : null
  if (!src || known === false) {
    return (
      <div role={label ? 'img' : undefined} aria-label={label} className={cn('relative grid place-items-center overflow-hidden bg-card p-3 text-center', className)}>
        {title ? <span className="line-clamp-3 text-[13px] font-bold leading-tight text-foreground">{title}</span> : <div aria-hidden className="absolute inset-0 animate-pulse bg-secondary/50" />}
      </div>
    )
  }
  return (
    <div role={label ? 'img' : undefined} aria-label={label} className={cn('relative overflow-hidden bg-card', className)}>
      {shelf && known === null ? (
        <span aria-hidden className="absolute inset-0 grid place-items-center text-muted-foreground">
          <Cells className="size-4" />
        </span>
      ) : null}
      <img
        src={src}
        alt=""
        decoding="async"
        onLoad={() => setState({ src, ok: true })}
        onError={() => setState({ src, ok: false })}
        className={cn('absolute inset-0 size-full object-cover', !known && 'opacity-0')}
        {...adultBlur(fogged)}
      />
      {known && r < 1 ? <ArrivingCover src={src} at={r} live masked={fogged} /> : null}
    </div>
  )
}

/**
 * The name doubling as the progress bar, kryo.to's components/upload-title-bar.tsx:
 * `Gunpoint` at 50% is `Gunp` and four quiet cells with one light running
 * along them, capped at `maxChars` slots. Pass `hidden` when the server has
 * masked the name already (`title` is then only the letters that are in).
 * `wrap` lets a finished name break over lines instead of ending in "...".
 */
export function TitleBar({ title, reveal, maxChars = 18, hidden, wrap }: { title: string; reveal: number; maxChars?: number; hidden?: number; wrap?: boolean }) {
  const masked = hidden !== undefined
  const chars = [...(masked ? title : title.trim() || 'UNTITLED')]
  const over = chars.length > maxChars
  const limit = masked ? chars.length + hidden : over ? maxChars : chars.length
  const shown = masked ? chars.length : Math.min(Math.ceil(clamp01(reveal) * limit), limit)
  const left = reveal >= 1 && (!masked || hidden === 0) ? 0 : limit - shown

  if (left <= 0) {
    const name = chars.join('')
    if (wrap) return <span className="block font-bold text-foreground [overflow-wrap:anywhere]">{name}</span>
    const text = over ? `${chars.slice(0, Math.max(1, maxChars - 3)).join('').trimEnd()}...` : name
    return <span className="block whitespace-pre font-bold text-foreground">{text}</span>
  }

  return (
    <span className={cn('block', wrap ? '[overflow-wrap:anywhere]' : 'overflow-hidden whitespace-pre')}>
      <span className="font-bold text-foreground">{chars.slice(0, shown).join('')}</span>
      <PixelBar at={null} cells={left} className="ms-px text-muted-foreground" />
    </span>
  )
}
