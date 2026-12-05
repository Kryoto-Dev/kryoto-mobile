import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react'
import { Bell, BellRing, Download, Heart, LifeBuoy, MessageCircle, Palette, PenLine, QrCode, Settings as SettingsIcon, Shield, User } from '@/ui/pixel-icons'
import { Button, Caption, Check, Section } from '@/ui'
import { isTauri } from '@/lib/bridge'
import { anchorId } from '@/lib/setting-anchor'
import { API, openExternal, parseSignInCode, socialOn } from '@/mobile/auth'
import { AdultArtSetting } from '@/mobile/adult'
import { SameGameSetting } from '@/mobile/players'
import { useApp, type SettingsSection } from '@/mobile/context'
import { Block, Busy, LinkRow, Note, Notice, PageHeader } from '@/mobile/parts'
import { MOBILE_NOTIFICATIONS, mobileAction, mobileStatus, notificationPrefs, saveNotificationPrefs, type MobileStatus } from '@/mobile/platform'
import { RemoteConsentCard } from '@/mobile/remote'
import { ScanCancelled, scanQr } from '@/mobile/scan'
import { AccountTab } from '@/mobile/account/settings/Account'
import { AppearanceTab } from '@/mobile/account/settings/Appearance'
import { NotificationsTab } from '@/mobile/account/settings/Notifications'
import { SecurityTab } from '@/mobile/account/settings/Security'
import { SupportTab } from '@/mobile/account/settings/Support'
import { useT } from '@/i18n'

// Chat's settings need the encrypted engine, which loads with chat (App.tsx).
const ChatSettingsScreen = lazy(() => import('@/mobile/Chat').then((m) => ({ default: m.ChatSettingsScreen })))

/**
 * Kryoto Mobile's one Settings area, opened from Profile. Four groups: this
 * phone, your PC and Remote, friends and chat, and the kryo.to account. Each
 * row opens a page of its own here; the account's pages save to kryo.to, so
 * the site and the other apps follow.
 */

const TITLE: Record<SettingsSection, string> = {
  phone: 'mobile.settings.section.phone',
  chat: 'mobile.settings.section.chat',
  account: 'mobile.settings.section.account',
  appearance: 'mobile.settings.section.appearance',
  notifications: 'mobile.settings.section.notifications',
  security: 'mobile.settings.section.security',
  donations: 'mobile.settings.section.donations',
}

/** The account's pages need it signed in; the phone's own do not. */
const ACCOUNT_PAGES: ReadonlySet<SettingsSection> = new Set(['account', 'appearance', 'notifications', 'security', 'donations'])

export function SettingsPage({ section }: { section?: SettingsSection }) {
  const t = useT()
  const { back, token, me, signIn } = useApp()
  if (!section) return <SettingsHome />
  const page = (body: ReactNode) => (
    <div className="flex min-h-full flex-col">
      <PageHeader title={t(TITLE[section])} onBack={back} />
      <div className="grid gap-5 px-4 pb-8 pt-4">{body}</div>
    </div>
  )
  if (ACCOUNT_PAGES.has(section) && !token) {
    return page(
      <Notice title={t('mobile.settings.signInFirst')} body={t('mobile.settings.signInFirstBody')}>
        <Button variant="primary" onClick={signIn}>
          {t('mobile.settings.signIn')}
        </Button>
      </Notice>,
    )
  }
  if (ACCOUNT_PAGES.has(section) && !me) return page(<Busy label={t('mobile.settings.loadingAccount')} />)
  switch (section) {
    case 'phone':
      return page(<PhoneNotifications />)
    case 'chat':
      return page(
        <Suspense fallback={<Busy />}>
          <ChatSettingsScreen />
        </Suspense>,
      )
    case 'account':
      return page(<AccountTab />)
    case 'appearance':
      return page(<AppearanceTab />)
    case 'notifications':
      return page(<NotificationsTab />)
    case 'security':
      return page(<SecurityTab />)
    case 'donations':
      return page(<SupportTab />)
  }
}

function SettingsHome() {
  const t = useT()
  const { back, push, me, signedIn, signIn, toast } = useApp()
  const open = (section: SettingsSection) => push({ kind: 'settings', section })

  const scanSignIn = async () => {
    try {
      const code = parseSignInCode(await scanQr())
      if (!code) {
        toast(t('mobile.settings.scanNotSignIn'))
        return
      }
      push({ kind: 'approve', code })
    } catch (e) {
      if (!(e instanceof ScanCancelled)) toast(e instanceof Error ? e.message : String(e))
    }
  }

  return (
    <div className="flex min-h-full flex-col">
      <PageHeader title={t('mobile.settings.title')} onBack={back} />
      <div className="grid gap-7 px-4 pb-8 pt-4">
        <Section title={t('mobile.settings.group.phone')}>
          <LinkRow icon={<Bell />} label={t('mobile.settings.section.phone')} hint={t('mobile.settings.phone.hint')} onClick={() => open('phone')} />
          {/* Signed in, adult art is the account's choice: Appearance below. */}
          {signedIn ? null : <AdultArtSetting />}
          <AppUpdates />
        </Section>

        <Section title={t('mobile.settings.group.pc')}>
          <YourPc />
        </Section>

        {socialOn(me) ? (
          <Section title={t('mobile.settings.group.friends')}>
            <LinkRow icon={<MessageCircle />} label={t('mobile.settings.section.chat')} hint={t('mobile.settings.chat.hint')} onClick={() => open('chat')} />
            <SameGameSetting />
          </Section>
        ) : null}

        <Section title={t('mobile.settings.group.account')}>
          {signedIn ? (
            <>
              <Note>{t('mobile.settings.accountSyncNote')}</Note>
              <LinkRow icon={<PenLine />} label={t('mobile.settings.editProfile')} hint={t('mobile.settings.editProfileHint')} onClick={() => push({ kind: 'editProfile' })} />
              <LinkRow icon={<User />} label={t('mobile.settings.section.account')} hint={t('mobile.settings.accountHint')} onClick={() => open('account')} />
              <LinkRow icon={<Palette />} label={t('mobile.settings.section.appearance')} hint={t('mobile.settings.appearanceHint')} onClick={() => open('appearance')} />
              <LinkRow icon={<BellRing />} label={t('mobile.settings.section.notifications')} hint={t('mobile.settings.notificationsHint')} onClick={() => open('notifications')} />
              <LinkRow icon={<Shield />} label={t('mobile.settings.section.security')} hint={t('mobile.settings.securityHint')} onClick={() => open('security')} />
              <LinkRow icon={<Heart />} label={t('mobile.settings.section.donations')} hint={t('mobile.settings.donationsHint')} onClick={() => open('donations')} />
              {isTauri() ? <LinkRow icon={<QrCode />} label={t('mobile.settings.signInAnother')} hint={t('mobile.settings.signInAnotherHint')} onClick={() => void scanSignIn()} /> : null}
              <LinkRow icon={<LifeBuoy />} label={t('mobile.settings.support')} hint={t('mobile.settings.supportHint')} external onClick={() => void openExternal(`${API}/support`)} />
            </>
          ) : (
            <Block>
              <Note>{t('mobile.settings.signedOutAccountNote')}</Note>
              <Button variant="primary" onClick={signIn}>
                {t('mobile.settings.signIn')}
              </Button>
            </Block>
          )}
        </Section>

        <p className="text-center text-[10px] uppercase tracking-[0.3em] text-muted-foreground">{t('mobile.app.version', { version: __APP_VERSION__ })}</p>
      </div>
    </div>
  )
}

/** The phone's update check (Kryoto Mobile Preview: newer Preview builds, from the `preview` pre-release). */
function AppUpdates() {
  const t = useT()
  const { toast, fail } = useApp()
  const [updating, setUpdating] = useState<string | null>(null)
  if (!isTauri()) return <Note>{t('mobile.settings.updates.installedNote', { version: __APP_VERSION__ })}</Note>
  return (
    <Block>
      <div className="grid gap-0.5">
        <span className="text-xs font-bold text-foreground">{t('mobile.settings.updates.title')}</span>
        <Caption>{t('mobile.settings.updates.installed', { version: __APP_VERSION__ })}</Caption>
      </div>
      <Note>{t('mobile.settings.updates.note')}</Note>
      <Button
        disabled={!!updating}
        onClick={() => {
          setUpdating(t('mobile.settings.updates.checking'))
          void mobileAction<{ available: boolean; version: string }>('checkUpdate')
            .then(async (u) => {
              if (!u.available) {
                toast(t('mobile.settings.updates.newest'))
                return
              }
              setUpdating(t('mobile.settings.updates.downloading', { version: u.version }))
              await mobileAction('installUpdate')
            })
            .catch((e: unknown) => toast(fail(e)))
            .finally(() => setUpdating(null))
        }}
      >
        <Download className="size-3" />
        {updating ?? t('mobile.settings.updates.check')}
      </Button>
    </Block>
  )
}

/** The linked PC, how it is reached, and Remote for the account. */
function YourPc() {
  const t = useT()
  const { links, setLinks, link, push, toast, signedIn } = useApp()
  const { state, route } = link
  const linked = !!(links.lan || links.relay)
  const pcName = links.lan?.name || links.relay?.name || ''
  // What the last answer actually came through; before the first one, what is set up.
  const how =
    state === 'offline'
      ? t('mobile.settings.pc.notConnected')
      : route === 'lan'
        ? t('mobile.settings.pc.local')
        : route === 'relay'
          ? t('mobile.settings.pc.remote')
          : links.lan
            ? t('mobile.settings.pc.local')
            : t('mobile.settings.pc.remote')
  return (
    <Block>
      {linked ? (
        <>
          <div className="grid gap-0.5">
            <span className="text-xs font-bold text-foreground">{pcName || t('mobile.settings.pc.fallbackName')}</span>
            <Caption>{how}</Caption>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => push({ kind: 'connect' })}>
              {t('mobile.settings.pc.change')}
            </Button>
            <Button
              size="sm"
              variant="danger"
              onClick={() => {
                setLinks({})
                toast(t('mobile.settings.pc.forgot', { name: pcName || t('mobile.settings.pc.fallbackNameLower') }), { undo: () => setLinks(links) })
              }}
            >
              {t('mobile.settings.pc.forget')}
            </Button>
          </div>
        </>
      ) : (
        <>
          <Note>{t('mobile.settings.pc.noneNote')}</Note>
          <Button size="sm" onClick={() => push({ kind: 'connect' })}>
            {t('mobile.settings.pc.connect')}
          </Button>
        </>
      )}
      {signedIn ? (
        <div id={anchorId('remote')} className="border-t border-border pt-3">
          <RemoteConsentCard compact />
        </div>
      ) : null}
    </Block>
  )
}

/** This app's own alerts: Android's permission, then each kind of alert. They do not change what kryo.to sends elsewhere. */
function PhoneNotifications() {
  const t = useT()
  const { token, push, toast, fail } = useApp()
  const [prefs, setPrefs] = useState(notificationPrefs)
  const [status, setStatus] = useState<MobileStatus | null>(null)
  useEffect(() => {
    const refresh = () => {
      if (isTauri()) void mobileStatus().then(setStatus).catch(() => {})
    }
    refresh()
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [])
  return (
    <>
      <div id={anchorId('phone-notifications')} className="grid gap-3">
        <Note>{t('mobile.settings.phone.intro')}</Note>
        {isTauri() ? (
          <div className="flex flex-wrap gap-2">
            {status && !status.notifications ? (
              <Button variant="primary" onClick={() => mobileAction<MobileStatus>('enable').then(setStatus).catch((e: unknown) => toast(fail(e)))}>
                {t('mobile.settings.phone.allow')}
              </Button>
            ) : null}
            <Button onClick={() => mobileAction('settings').catch((e: unknown) => toast(fail(e)))}>
              <SettingsIcon className="size-3" />
              {t('mobile.settings.phone.androidSettings')}
            </Button>
          </div>
        ) : null}
        {MOBILE_NOTIFICATIONS.map(([key, , hint]) => (
          <div key={key} className="grid gap-1.5 border-t border-border pt-3">
            <Check
              checked={prefs[key]}
              onChange={(on) => {
                const next = { ...prefs, [key]: on }
                setPrefs(next)
                saveNotificationPrefs(next)
              }}
              label={t(`mobile.settings.phone.pref.${key}.title`)}
            />
            {hint ? <Note>{t(`mobile.settings.phone.pref.${key}.hint`)}</Note> : null}
          </div>
        ))}
        {!token ? <Note>{t('mobile.settings.phone.signedOutNote')}</Note> : null}
      </div>
      {token ? <LinkRow label={t('mobile.settings.phone.howReaches')} hint={t('mobile.settings.phone.howReachesHint')} onClick={() => push({ kind: 'settings', section: 'notifications' })} /> : null}
    </>
  )
}
