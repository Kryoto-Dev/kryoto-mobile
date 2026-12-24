import { useCallback, useEffect, useState } from 'react'
import { BellRing, Lock } from '@/ui/pixel-icons'
import { Busy, Button, Modal } from '@/ui'
import { cn } from '@/lib/utils'
import { API } from '@/mobile/auth'
import { useApp } from '@/mobile/context'
import { LinkRow, Notice } from '@/mobile/parts'
import { acct, FLUXER_INVITE_URL } from '@/mobile/account/api'
import { LinkOut, Panel, SaveBar, Status } from '@/mobile/account/forms'
import { useI18n } from '@/i18n'
import {
  CHANNEL_LABEL,
  NOTIFICATION_CHANNELS,
  NOTIFICATION_GROUPS,
  NOTIFICATION_META,
  NOTIFICATION_TYPES,
  isChannelAllowed,
  isForced,
  type NotificationChannel,
  type NotificationPrefs,
  type NotificationType,
} from '@/mobile/account/settings/notification-meta'


/** The groups' names as messages; the list above names them in English. */
const GROUP_KEY: Record<(typeof NOTIFICATION_GROUPS)[number], string> = {
  'Your requests': 'mobile.notify.group.requests',
  News: 'mobile.notify.group.news',
  Community: 'mobile.notify.group.community',
  Testing: 'mobile.notify.group.testing',
  Account: 'mobile.notify.group.account',
  Staff: 'mobile.notify.group.staff',
}

/** What each channel is, as seen from the phone. */
/** Message keys. */
const CHANNEL_HINT: Record<NotificationChannel, string> = {
  inapp: 'mobile.notify.theBellOnKryoTo',
  email: 'mobile.notify.securityAlertsOnlyEverythingElse',
  push: 'mobile.notify.aNotificationFromABrowser',
  discord: 'mobile.notify.aDirectMessageFromThe',
}

type Availability = Record<NotificationChannel, boolean>
type Loaded = { prefs: NotificationPrefs; available: Availability; emailVerified: boolean; staff?: boolean }

/**
 * Settings > Notifications: every notification type against every channel it
 * may use, as kryo.to's NotificationPreferences draws it, saved together with
 * the bar. The browser web-push toggle is left out: it registers a browser, and
 * this phone's own notifications live on their own screen.
 */
export function NotificationsTab() {
  const { t, has } = useI18n()
  const { token, push, fail } = useApp()
  const [data, setData] = useState<Loaded | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [prefs, setPrefs] = useState<NotificationPrefs | null>(null)
  const [savedPrefs, setSavedPrefs] = useState<NotificationPrefs | null>(null)
  const [discordChoice, setDiscordChoice] = useState<NotificationType | null>(null)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState<{ msg: string; ok: boolean } | null>(null)
  const [testing, setTesting] = useState(false)
  const [testStatus, setTestStatus] = useState<{ msg: string; ok: boolean } | null>(null)

  const load = useCallback(() => {
    setError(null)
    acct<Loaded>(token, '/api/notifications/prefs')
      .then((r) => {
        setData(r)
        setPrefs(r.prefs)
        setSavedPrefs(r.prefs)
      })
      .catch((e) => setError(fail(e)))
    // fail only reads fresh context; load again only when the account changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token])
  useEffect(load, [load])

  const dirty = prefs !== null && savedPrefs !== null && JSON.stringify(prefs) !== JSON.stringify(savedPrefs)

  function toggle(type: NotificationType, channel: NotificationChannel) {
    if (!prefs || isForced(type, channel) || !isChannelAllowed(type, channel)) return
    const current = prefs[type] ?? []
    if (channel === 'discord' && !current.includes(channel)) {
      setDiscordChoice(type)
      return
    }
    setStatus(null)
    setPrefs({ ...prefs, [type]: current.includes(channel) ? current.filter((c) => c !== channel) : [...current, channel] })
  }

  function enableDiscord() {
    const type = discordChoice
    setDiscordChoice(null)
    if (!type) return
    setStatus(null)
    setPrefs((p) => (p ? { ...p, [type]: [...new Set([...(p[type] ?? []), 'discord' as const])] } : p))
  }

  async function save() {
    if (!prefs) return
    setBusy(true)
    setStatus(null)
    try {
      const r = await acct<{ prefs: NotificationPrefs; available?: Availability }>(token, '/api/notifications/prefs', { method: 'PUT', body: { prefs } })
      setPrefs(r.prefs)
      setSavedPrefs(r.prefs)
      const available = r.available
      if (available) setData((d) => (d ? { ...d, available } : d))
      setStatus({ msg: t('mobile.notify.notificationSettingsSaved'), ok: true })
    } catch (e) {
      setStatus({ msg: fail(e), ok: false })
    } finally {
      setBusy(false)
    }
  }

  async function sendTest() {
    setTesting(true)
    setTestStatus(null)
    try {
      const r = await acct<{ message?: string }>(token, '/api/notifications/test', { method: 'POST' })
      setTestStatus({ msg: r.message ?? t('mobile.notify.sent'), ok: true })
    } catch (e) {
      setTestStatus({ msg: fail(e), ok: false })
    } finally {
      setTesting(false)
    }
  }

  // This phone's own alerts are a setting of the app, kept with This phone in Settings.
  const phoneRow = <LinkRow label={t('mobile.settings.notificationsOnThisPhone')} hint={t('mobile.notify.whatAndroidShowsFromKryoto')} onClick={() => push({ kind: 'settings', section: 'phone' })} />

  if (!data || !prefs) {
    return (
      <>
        {phoneRow}
        {error ? (
          <Notice title={t('mobile.notify.couldntLoadYourNotificationSettings')} body={error} retry={load} />
        ) : (
          <p className="flex items-center gap-2 py-6 text-[10px] uppercase tracking-[0.2em] text-muted-foreground">
            <Busy className="size-3" /> {t('mobile.notify.loadingPreferences')}
          </p>
        )}
      </>
    )
  }

  const { available, emailVerified, staff } = data
  // A type newer than its message keeps the words of its own file, as on kryo.to.
  const kept = (key: string, own: string) => (has(key) ? t(key) : own)
  const channelWord = (channel: NotificationChannel) => kept(`mobile.notify.channel.${channel}`, CHANNEL_LABEL[channel])

  return (
    <>
      <p className="text-xs leading-relaxed text-muted-foreground">{t('mobile.notify.chooseHowKryotoReachesYou')}</p>
      {phoneRow}

      {discordChoice ? (
        <Modal
          title={t('mobile.notify.enableFluxerDms')}
          onClose={() => setDiscordChoice(null)}
          footer={
            <>
              <Button variant="ghost" onClick={() => setDiscordChoice(null)}>
                {t('common.cancel')}
              </Button>
              <Button variant="primary" disabled={!available.discord} onClick={enableDiscord}>
                {t('mobile.notify.iJoinedEnableDms')}
              </Button>
            </>
          }
        >
          <p className="text-xs leading-relaxed text-muted-foreground">{t('mobile.notify.joinTheKryotoFluxerCommunity')}</p>
          <p className="text-xs leading-relaxed text-foreground">{t('mobile.notify.useTheSameFluxerAccount')}</p>
          {!available.discord ? <LinkOut label={t('mobile.notify.linkYourFluxerAccountFirst')} url={`${API}/api/auth/fluxer?next=/settings`} /> : null}
          <LinkOut label={t('mobile.notify.joinTheKryotoFluxer')} url={FLUXER_INVITE_URL} />
        </Modal>
      ) : null}

      <div className="grid gap-2">
        {NOTIFICATION_CHANNELS.map((channel) => {
          const ok = available[channel]
          const why = channel === 'email' && !emailVerified ? t('mobile.notify.verifyYourEmailAddressFirst') : channel === 'discord' && !ok ? t('mobile.notify.noFluxerAccountLinked') : !ok ? t('mobile.notify.notConfiguredOnThisServer') : t(CHANNEL_HINT[channel])
          return (
            <div key={channel} className={cn('kryo-radius border p-3', ok ? 'border-border' : 'border-dashed border-border/60')}>
              <p className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.2em] text-foreground">
                {channelWord(channel)}
                {!ok ? <span className="font-normal text-muted-foreground">{t('mobile.notify.unavailable')}</span> : null}
              </p>
              <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
                {why}
                {channel === 'discord' ? ` ${t('mobile.notify.joinTheKryotoFluxerAnd')}` : ''}
              </p>
            </div>
          )
        })}
        <LinkOut label={t('mobile.notify.joinTheKryotoFluxer')} url={FLUXER_INVITE_URL} />
        {!available.discord ? <LinkOut label={t('mobile.notify.linkYourFluxerAccount')} url={`${API}/api/auth/fluxer?next=/settings`} /> : null}
      </div>

      {NOTIFICATION_GROUPS.filter((group) => group !== 'Staff' || staff).map((group) => {
        const types = NOTIFICATION_TYPES.filter((t) => NOTIFICATION_META[t].group === group && !NOTIFICATION_META[t].retired)
        if (types.length === 0) return null
        return (
          <Panel key={group} title={kept(GROUP_KEY[group], group)}>
            <div className="grid gap-3">
              {types.map((type) => {
                const meta = NOTIFICATION_META[type]
                const label = kept(`mobile.notify.type.${type}.label`, meta.label)
                const on = prefs[type] ?? []
                return (
                  <div key={type} className="grid gap-1.5 border-b border-border pb-3 last:border-b-0 last:pb-0">
                    <p className="text-xs text-foreground">{label}</p>
                    <p className="text-[11px] leading-relaxed text-muted-foreground">{kept(`mobile.notify.type.${type}.description`, meta.description)}</p>
                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      {NOTIFICATION_CHANNELS.filter((channel) => isChannelAllowed(type, channel)).map((channel) => {
                        const checked = on.includes(channel)
                        const locked = isForced(type, channel)
                        return (
                          <button
                            key={channel}
                            type="button"
                            role="switch"
                            aria-checked={checked}
                            aria-label={t('mobile.notify.via', { type: label, channel: channelWord(channel) })}
                            disabled={locked}
                            onClick={() => toggle(type, channel)}
                            className={cn(
                              'kryo-pill inline-flex h-7 items-center gap-1 border px-3 text-[10px] font-bold uppercase tracking-wider transition-colors',
                              checked ? 'border-primary bg-primary text-primary-foreground' : 'border-border text-muted-foreground',
                              locked && 'cursor-not-allowed opacity-70',
                              // Switched on but with nowhere to go: shown, not hidden, so nobody believes it is working.
                              checked && !available[channel] && 'border-dashed opacity-50',
                            )}
                          >
                            {locked ? <Lock className="size-3" aria-hidden /> : null}
                            {channelWord(channel)}
                          </button>
                        )
                      })}
                    </div>
                    {isForced(type, 'email') ? <p className="text-[11px] text-muted-foreground">{t('mobile.notify.alwaysOnSecurityMailCannot')}</p> : null}
                  </div>
                )
              })}
            </div>
          </Panel>
        )
      })}

      <div className="kryo-radius grid gap-2 border border-border bg-card p-3">
        <div>
          <Button disabled={testing} onClick={() => void sendTest()}>
            {testing ? <Busy className="size-3" /> : <BellRing className="size-3" />}
            {t('mobile.notify.sendMeATest')}
          </Button>
        </div>
        <p className="text-[11px] text-muted-foreground">{t('mobile.notify.goesOutOverEveryChannel')}</p>
        <Status msg={testStatus?.msg} ok={testStatus?.ok} />
      </div>

      <SaveBar dirty={dirty} busy={busy} onSave={() => void save()} onReset={() => { setPrefs(savedPrefs); setStatus(null) }} status={status} />
    </>
  )
}
