import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react'
import { Bell, BellRing, Download, Heart, LifeBuoy, MessageCircle, Palette, PenLine, QrCode, Settings as SettingsIcon, Shield, User } from '@/ui/pixel-icons'
import { Button, Caption, Check, Section } from '@/ui'
import { isTauri } from '@/lib/bridge'
import { IS_PREVIEW_BUILD } from '@/lib/endpoint'
import { anchorId } from '@/lib/setting-anchor'
import { API, openExternal, parseSignInCode, socialOn } from '@/mobile/auth'
import { AdultArtSetting } from '@/mobile/adult'
import { LookOptions } from '@/mobile/design'
import { SameGameSetting } from '@/mobile/players'
import { useApp, type SettingsSection } from '@/mobile/context'
import { Block, Busy, LinkRow, Note, Notice, PageHeader } from '@/mobile/parts'
import { MOBILE_NOTIFICATIONS, checkAppUpdate, installAppUpdate, mobileAction, mobileStatus, notificationPrefs, saveNotificationPrefs, type MobileStatus } from '@/mobile/platform'
import { store } from '@/mobile/storage'
import { ToggleRow } from '@/mobile/account/forms'
import { RemoteConsentCard } from '@/mobile/remote'
import { ScanCancelled, scanQr } from '@/mobile/scan'
import { AccountTab } from '@/mobile/account/settings/Account'
import { AppearanceTab } from '@/mobile/account/settings/Appearance'
import { NotificationsTab } from '@/mobile/account/settings/Notifications'
import { SecurityTab } from '@/mobile/account/settings/Security'
import { SupportTab } from '@/mobile/account/settings/Support'
import { useT } from '@/i18n'
import { wordsOf } from '@/mobile/said'

// Chat's settings need the encrypted engine, which loads with chat (App.tsx).
const ChatSettingsScreen = lazy(() => import('@/mobile/Chat').then((m) => ({ default: m.ChatSettingsScreen })))

/**
 * Kryoto Mobile's one Settings area, opened from Profile. Four groups: this
 * phone, your PC and Remote, friends and chat, and the kryo.to account. Each
 * row opens a page of its own here; the account's pages save to kryo.to, so
 * the site and the other apps follow.
 */

/** Message keys. */
const TITLE: Record<SettingsSection, string> = {
  phone: 'mobile.settings.notificationsOnThisPhone',
  chat: 'mobile.settings.chatAndCalls',
  account: 'mobile.settings.account',
  appearance: 'settings.page.appearance',
  notifications: 'shell.menu.notifications',
  security: 'settings.page.security',
  donations: 'shell.menu.perks',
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
  // Signed out, Appearance is this phone's design and its options; the rest is the account's.
  if (section === 'appearance' && !token) {
    return page(
      <>
        <LookOptions />
        <Block>
          <Note>{t('mobile.settings.themePaletteCornersMotionAnd')}</Note>
          <Button variant="primary" onClick={signIn}>
            {t('chat.web.signIn')}
          </Button>
        </Block>
      </>,
    )
  }
  if (ACCOUNT_PAGES.has(section) && !token) {
    return page(
      <Notice title={t('mobile.settings.signInFirst')} body={t('mobile.settings.theseSettingsBelongToYour')}>
        <Button variant="primary" onClick={signIn}>
          {t('chat.web.signIn')}
        </Button>
      </Notice>,
    )
  }
  if (ACCOUNT_PAGES.has(section) && !me) return page(<Busy label={t('mobile.settings.loadingYourAccount')} />)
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
      const code = parseSignInCode(
        await scanQr({
          t,
          title: t('mobile.settings.signInOnKryoTo'),
          hint: t('mobile.settings.holdThePhoneSteadyOver'),
          steps: [t('mobile.settings.openKryoToOnThe'), t('mobile.settings.chooseSignInWithYour'), t('mobile.settings.scanTheCodeItShows')],
        }),
      )
      if (!code) {
        toast(t('mobile.settings.thatIsNotAKryo'))
        return
      }
      push({ kind: 'approve', code })
    } catch (e) {
      if (!(e instanceof ScanCancelled)) toast(wordsOf(t, e))
    }
  }

  return (
    <div className="flex min-h-full flex-col">
      <PageHeader title={t('shell.menu.settings')} onBack={back} />
      <div className="grid gap-7 px-4 pb-8 pt-4">
        <Section title={t('mobile.settings.thisPhone')}>
          <LinkRow icon={<Bell />} label={t('mobile.settings.notificationsOnThisPhone')} hint={t('mobile.settings.downloadsChatAndNewsEven')} onClick={() => open('phone')} />
          {/* Signed in, adult art is the account's choice: Appearance below. */}
          {signedIn ? null : <AdultArtSetting />}
          {signedIn ? null : <LinkRow icon={<Palette />} label={t('settings.page.appearance')} hint={t('mobile.settings.designTextSizeDensityAnd')} onClick={() => open('appearance')} />}
          <AppUpdates />
        </Section>

        <Section title={t('mobile.settings.yourPcAndRemote')}>
          <YourPc />
        </Section>

        {socialOn(me) ? (
          <Section title={t('friends.page.groupFriends')}>
            <LinkRow icon={<MessageCircle />} label={t('mobile.settings.chatAndCalls')} hint={t('mobile.settings.chatOnThisPhoneRead')} onClick={() => open('chat')} />
            <SameGameSetting />
          </Section>
        ) : null}

        <Section title={t('mobile.settings.yourKryoToAccount')}>
          {signedIn ? (
            <>
              <Note>{t('mobile.settings.savedToYourAccountSo')}</Note>
              <LinkRow icon={<PenLine />} label={t('mobile.settings.editProfile')} hint={t('mobile.settings.pictureBannerNameBioAnd')} onClick={() => push({ kind: 'editProfile' })} />
              <LinkRow icon={<User />} label={t('mobile.settings.account')} hint={t('mobile.settings.emailTheDieFluxerAnd')} onClick={() => open('account')} />
              <LinkRow icon={<Palette />} label={t('settings.page.appearance')} hint={t('mobile.settings.designTextSizeThemePalette')} onClick={() => open('appearance')} />
              <LinkRow icon={<BellRing />} label={t('shell.menu.notifications')} hint={t('mobile.settings.howKryoToReachesYou')} onClick={() => open('notifications')} />
              <LinkRow icon={<Shield />} label={t('settings.page.security')} hint={t('mobile.settings.passwordRecoveryCodeSignedIn')} onClick={() => open('security')} />
              <LinkRow icon={<Heart />} label={t('shell.menu.perks')} hint={t('mobile.settings.claimADonationYourName')} onClick={() => open('donations')} />
              {isTauri() ? <LinkRow icon={<QrCode />} label={t('mobile.settings.signInOnAnotherDevice')} hint={t('mobile.settings.scanTheQrCodeUnder')} onClick={() => void scanSignIn()} /> : null}
              <LinkRow icon={<LifeBuoy />} label={t('shell.menu.support')} hint={t('mobile.settings.getHelpWithAGame')} external onClick={() => void openExternal(`${API}/support`)} />
            </>
          ) : (
            <Block>
              <Note>{t('mobile.settings.yourProfileHowItLooks')}</Note>
              <Button variant="primary" onClick={signIn}>
                {t('chat.web.signIn')}
              </Button>
            </Block>
          )}
        </Section>

        <p className="text-center text-[10px] uppercase tracking-[0.3em] text-muted-foreground">Kryoto Mobile {__APP_VERSION__}</p>
      </div>
    </div>
  )
}

/**
 * The phone's update check (Kryoto Mobile Preview: newer Preview builds, from
 * the `preview` pre-release). When GitHub does not answer, the Kryoto Nodes
 * stand in (platform.ts `checkAppUpdate`), with a quiet line saying so.
 */
function AppUpdates() {
  const t = useT()
  const { toast, fail } = useApp()
  const [updating, setUpdating] = useState<string | null>(null)
  const [fromNodes, setFromNodes] = useState(false)
  const [nodes, setNodes] = useState(store.nodes)
  if (!isTauri()) return <Note>{t('mobile.settings.installedVersionDot', { version: __APP_VERSION__ })}</Note>
  return (
    <Block>
      <div className="grid gap-0.5">
        <span className="text-xs font-bold text-foreground">{t('mobile.settings.appUpdates')}</span>
        <Caption>{t('mobile.settings.installedVersion', { version: __APP_VERSION__ })}</Caption>
      </div>
      <Note>{t('mobile.settings.updatesKeepYourAccountAnd')}</Note>
      <Button
        disabled={!!updating}
        onClick={() => {
          setUpdating(t('chat.security.checking'))
          setFromNodes(false)
          void checkAppUpdate()
            .then(async (u) => {
              setFromNodes(u.from === 'nodes')
              if (!u.available) {
                toast(t('update.newest'))
                return
              }
              setUpdating(t('mobile.settings.downloadingVersion', { version: u.version }))
              await installAppUpdate(u)
            })
            .catch((e: unknown) => toast(fail(e)))
            .finally(() => setUpdating(null))
        }}
      >
        <Download className="size-3" />
        {updating ?? t('update.check')}
      </Button>
      {fromNodes ? <Caption>{t('mobile.settings.fromNodes')}</Caption> : null}
      {IS_PREVIEW_BUILD ? null : (
        <ToggleRow
          label={t('settings.nodes.use')}
          hint={t('mobile.settings.nodesHint')}
          checked={nodes}
          onChange={(on) => {
            store.setNodes(on)
            setNodes(on)
          }}
        />
      )}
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
      ? t('mobile.settings.notConnectedRightNow')
      : route === 'lan'
        ? t('mobile.settings.localOnThisWiFi')
        : route === 'relay'
          ? t('mobile.settings.remoteThroughKryoTo')
          : links.lan
            ? t('mobile.settings.localOnThisWiFi')
            : t('mobile.settings.remoteThroughKryoTo')
  return (
    <Block>
      {linked ? (
        <>
          <div className="grid gap-0.5">
            <span className="text-xs font-bold text-foreground">{pcName || t('mobile.settings.yourPc')}</span>
            <Caption>{how}</Caption>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => push({ kind: 'connect' })}>
              {t('mobile.library.changeConnection')}
            </Button>
            <Button
              size="sm"
              variant="danger"
              onClick={() => {
                setLinks({})
                toast(t('mobile.settings.forgot', { name: pcName || t('mobile.yourPc') }), { undo: () => setLinks(links) })
              }}
            >
              {t('mobile.settings.forgetPc')}
            </Button>
          </div>
        </>
      ) : (
        <>
          <Note>{t('mobile.settings.noPcIsConnectedConnect')}</Note>
          <Button size="sm" onClick={() => push({ kind: 'connect' })}>
            {t('mobile.settings.connectAPc')}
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
        <Note>{t('mobile.settings.whatKryotoMobileShowsOn')}</Note>
        {isTauri() ? (
          <div className="flex flex-wrap gap-2">
            {status && !status.notifications ? (
              <Button variant="primary" onClick={() => mobileAction<MobileStatus>('enable').then(setStatus).catch((e: unknown) => toast(fail(e)))}>
                {t('mobile.settings.allowNotifications')}
              </Button>
            ) : null}
            <Button onClick={() => mobileAction('settings').catch((e: unknown) => toast(fail(e)))}>
              <SettingsIcon className="size-3" />
              {t('mobile.settings.androidSettings')}
            </Button>
          </div>
        ) : null}
        {MOBILE_NOTIFICATIONS.map(([key, title, hint]) => (
          <div key={key} className="grid gap-1.5 border-t border-border pt-3">
            <Check
              checked={prefs[key]}
              onChange={(on) => {
                const next = { ...prefs, [key]: on }
                setPrefs(next)
                saveNotificationPrefs(next)
              }}
              label={t(title)}
            />
            {hint ? <Note>{t(hint)}</Note> : null}
          </div>
        ))}
        {!token ? <Note>{t('mobile.settings.signInForRequestsCommunity')}</Note> : null}
      </div>
      {token ? <LinkRow label={t('mobile.settings.howKryoToReachesYou2')} hint={t('mobile.settings.onTheSiteByEmail')} onClick={() => push({ kind: 'settings', section: 'notifications' })} /> : null}
    </>
  )
}
