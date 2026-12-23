import { useState } from 'react'
import { useT } from '@/i18n'
import { PictureThumb, PictureViewer } from '@/ui/PictureViewer'
import { shotAt } from '@/lib/pictures'
import { ADULT_BLUR } from '@/mobile/blur'
import { Strip } from '@/mobile/parts'

/**
 * A game's screenshots: a strip of small ones on its page, and a tap opens them
 * full size over the whole screen (ui/PictureViewer.tsx, shared with Desktop).
 * kryo.to hands over Steam's 1920 one, which the strip once drew eight of (0.4
 * to 1.7 MB each) to paint 144px-tall tiles; it draws the 600 one, and the
 * viewer the 1920 one over it (lib/pictures.ts `shotAt`).
 */
export function ScreenshotStrip({ shots, title, nsfw, blur }: { shots: readonly string[]; title: string; nsfw: boolean; blur: boolean }) {
  const t = useT()
  const [open, setOpen] = useState<number | null>(null)
  if (!shots.length) return null
  return (
    <>
      <Strip>
        {shots.map((s, i) => (
          <PictureThumb
            key={s}
            src={shotAt(s, 'thumb')}
            // The small size is Steam's; if it is missing, the address as given.
            or={s}
            label={t('shots.open', { number: i + 1, count: shots.length })}
            onOpen={() => setOpen(i)}
            blur={blur ? ADULT_BLUR : undefined}
            className="kryo-radius aspect-video h-36 shrink-0 border border-border bg-card"
          />
        ))}
      </Strip>
      {open !== null ? (
        <PictureViewer
          title={title}
          pictures={shots.map((s, i) => ({ src: shotAt(s, 'full'), preview: shotAt(s, 'thumb'), alt: t('shots.alt', { title, number: i + 1 }), adult: nsfw }))}
          index={open}
          onIndex={setOpen}
          onClose={() => setOpen(null)}
        />
      ) : null}
    </>
  )
}
