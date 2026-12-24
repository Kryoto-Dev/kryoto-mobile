import { useState } from 'react'
import { Button, Caption } from '@/ui'
import { useApp } from '@/mobile/context'
import { Note } from '@/mobile/parts'
import { useT } from '@/i18n'
import { wordsOf } from '@/mobile/said'

/**
 * Remote, away from home (kryo.to lib/remote-consent.ts): off until the account
 * turns it on. Here, on kryo.to/remote, in Kryoto Desktop or in Kryoto Forge:
 * one answer for the account. Pairing on the PC's Wi-Fi does not need it.
 */

/** A message's key. */
const WHAT =
  'mobile.remote.what'

/** The question, or the switch: `compact` for Settings, where it is a setting. */
export function RemoteConsentCard({ compact = false }: { compact?: boolean }) {
  const t = useT()
  const { remote, setRemote, toast, signedIn } = useApp()
  const [saving, setSaving] = useState(false)
  if (!signedIn || !remote) return null

  const choose = async (enabled: boolean) => {
    setSaving(true)
    try {
      await setRemote(enabled)
      // Turning it off deletes what the PCs reported, so only turning it on
      // can be taken back. Away from Settings, the toast says where it lives.
      toast(enabled ? t('mobile.remote.remoteIsOn') : t('mobile.remote.remoteIsOff'), {
        undo: enabled ? () => choose(false) : undefined,
        setting: compact ? undefined : 'remote',
      })
    } catch (e) {
      toast(e instanceof Error ? wordsOf(t, e) : t('mobile.remote.couldNotSaveThat'))
    } finally {
      setSaving(false)
    }
  }

  if (compact) {
    return (
      <div className="grid gap-2">
        <div className="grid gap-0.5">
          <span className="text-xs font-bold text-foreground">{t('settings.phone.remoteAwayFromHome')}</span>
          <Caption>{remote.enabled ? t('mobile.remote.onForYourAccount') : t('game.properties.off')}</Caption>
        </div>
        <Note>{remote.enabled ? t(WHAT) : t('mobile.remote.nothingAboutYourPcsGoes')}</Note>
        <Button size="sm" variant={remote.enabled ? 'outline' : 'primary'} disabled={saving} onClick={() => void choose(!remote.enabled)}>
          {saving ? t('mobile.remote.saving') : remote.enabled ? t('settings.phone.turnOffRemote') : t('settings.phone.turnOnRemote')}
        </Button>
      </div>
    )
  }

  if (remote.enabled) return null
  return (
    <div className="grid gap-2">
      <span className="text-xs font-bold text-foreground">{remote.decided ? t('settings.phone.remoteIsOff') : t('mobile.remote.turnOnRemote')}</span>
      <Note>{t('mobile.remote.reachYourPcsAwayFrom')}</Note>
      <details className="group text-[11px] text-muted-foreground">
        <summary className="cursor-pointer list-none font-bold uppercase tracking-wider [&::-webkit-details-marker]:hidden">{t('mobile.remote.whatItShares')}</summary>
        <p className="mt-2 leading-relaxed">{t(WHAT)} {t('mobile.remote.offAgain')}</p>
      </details>
      <Button disabled={saving} onClick={() => void choose(true)}>
        {saving ? t('mobile.remote.saving') : t('settings.phone.turnOnRemote')}
      </Button>
    </div>
  )
}
