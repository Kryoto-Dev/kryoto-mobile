import { anchorId } from '@/lib/setting-anchor'
import type { SettingsSection } from '@/mobile/context'

/**
 * Places in Kryoto Mobile's Settings (src/mobile/Settings.tsx, opened from
 * Profile). A toast that names one opens it (`setting` in `ToastOptions`):
 * Settings opens on the right page, the setting scrolls into view and lights
 * for a moment, as on kryo.to and Kryoto Desktop.
 */

export type MobileSetting = 'remote' | 'phone-notifications'

/** The Settings page each one is on (none: the first page), and its anchor there. */
export const SETTING_PLACE: Record<MobileSetting, { section?: SettingsSection; anchor: string }> = {
  remote: { anchor: 'remote' },
  'phone-notifications': { section: 'phone', anchor: 'phone-notifications' },
}

/** How long the target stays lit. Matches `kryo-deep-link-flash` in styles.css. */
const FLASH_MS = 2000

/** Wait for the anchor (the page is only now being shown), then scroll to it and light it up. */
export function revealSetting(anchor: string): void {
  const started = Date.now()
  const attempt = () => {
    const el = document.getElementById(anchorId(anchor))
    if (!el) {
      if (Date.now() - started < 3000) window.setTimeout(attempt, 80)
      return
    }
    const still = document.documentElement.dataset.motion === 'reduced' || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    el.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'center' })
    el.classList.remove('kryo-deep-link-target')
    void el.offsetWidth
    el.classList.add('kryo-deep-link-target')
    window.setTimeout(() => el.classList.remove('kryo-deep-link-target'), FLASH_MS)
  }
  attempt()
}
