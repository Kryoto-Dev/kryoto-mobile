import { useState } from 'react'
import { Info } from '@/ui/pixel-icons'
import { useT } from '@/i18n'

/**
 * What a community update is, under its release in Release info. The words
 * are a copy of kryo.to's lib/community-update-rules.ts (COMMUNITY_BUILD_EXPLAINER),
 * kept as messages (mobile.game.community.*); change both together. A tap opens them in place: no sheet over the sheet.
 */

const LABEL = 'community update'

export function isCommunityRelease(release: { label?: string | null }): boolean {
  return (release.label ?? '').trim().toLowerCase() === LABEL
}

const SHORT = 'mobile.game.community.short'
const POINTS = [
  'mobile.game.community.optIn',
  'mobile.game.community.checked',
  'mobile.game.community.staff',
]
const VERIFIED = 'mobile.game.community.verified'
const UNVERIFIED =
  'mobile.game.community.unverified'

export function CommunityBuildNote() {
  const t = useT()
  const [open, setOpen] = useState(false)
  return (
    <div className="grid gap-1.5">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="inline-flex items-center gap-1.5 justify-self-start text-[11px] text-muted-foreground outline-none active:opacity-80 focus-visible:ring-2 focus-visible:ring-primary"
      >
        <Info className="size-3.5 shrink-0" aria-hidden />
        {t('mobile.game.whatIsACommunityUpdate')}
      </button>
      {open ? (
        <div className="grid gap-1.5 text-[11px] leading-relaxed text-muted-foreground">
          <p className="text-foreground">{t(SHORT)}</p>
          <ul className="grid list-disc gap-1 pl-4">
            {POINTS.map((p) => (
              <li key={p}>{t(p)}</li>
            ))}
          </ul>
          <p>
            {t(VERIFIED)} {t(UNVERIFIED)}
          </p>
        </div>
      ) : null}
    </div>
  )
}
