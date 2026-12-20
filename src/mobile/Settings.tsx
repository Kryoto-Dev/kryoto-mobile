import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react'
import { Bell, BellRing, Download, Heart, LifeBuoy, MessageCircle, Palette, PenLine, QrCode, Settings as SettingsIcon, Shield, User } from '@/ui/pixel-icons'
import { Button, Caption, Check, Section } from '@/ui'
import { isTauri } from '@/lib/bridge'
import { anchorId } from '@/lib/setting-anchor'
import { API, openExternal, parseSignInCode, socialOn } from '@/mobile/auth'
import { AdultArtSetting } from '@/mobile/adult'
import { LookOptions } from '@/mobile/design'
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

// Chat's settings need the encrypted engine, which loads with chat (App.tsx).
const ChatSettingsScreen = lazy(() => import('@/mobile/Chat').then((m) => ({ default: m.ChatSettingsScreen })))

/**
 * Kryoto Mobile's one Settings area, opened from Profile. Four groups: this
 * phone, your PC and Remote, friends and chat, and the kryo.to account. Each
 * row opens a page of its own here; the account's pages save to kryo.to, so
 * the site and the other apps follow.
 */

const TITLE: Record<SettingsSection, string> = {
  phone: 'Notifications on this phone',
  chat: 'Chat and calls',
  account: 'Account',
  appearance: 'Appearance',
  notifications: 'Notifications',
  security: 'Security',
  donations: 'Kryos and perks',
}

/** The account's pages need it signed in; the phone's own do not. */
const ACCOUNT_PAGES: ReadonlySet<SettingsSection> = new Set(['account', 'appearance', 'notifications', 'security', 'donations'])

export function SettingsPage({ section }: { section?: SettingsSection }) {
  const { back, token, me, signIn } = useApp()
  if (!section) return <SettingsHome />
  const page = (body: ReactNode) => (
    <div className="flex min-h-full flex-col">
      <PageHeader title={TITLE[section]} onBack={back} />
      <div className="grid gap-5 px-4 pb-8 pt-4">{body}</div>
    </div>
  )
  // Signed out, Appearance is this phone's design and its options; the rest is the account's.
  if (section === 'appearance' && !token) {
    return page(
      <>
        <LookOptions />
        <Block>
          <Note>Theme, palette, corners, motion and the rest of how Kryoto looks are on your kryo.to account.</Note>
          <Button variant="primary" onClick={signIn}>
            Sign in with kryo.to
          </Button>
        </Block>
      </>,
    )
  }
  if (ACCOUNT_PAGES.has(section) && !token) {
    return page(
      <Notice title="Sign in first" body="These settings belong to your kryo.to account.">
        <Button variant="primary" onClick={signIn}>
          Sign in with kryo.to
        </Button>
      </Notice>,
    )
  }
  if (ACCOUNT_PAGES.has(section) && !me) return page(<Busy label="Loading your account" />)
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
  const { back, push, me, signedIn, signIn, toast } = useApp()
  const open = (section: SettingsSection) => push({ kind: 'settings', section })

  const scanSignIn = async () => {
    try {
      const code = parseSignInCode(
        await scanQr({
          title: 'Sign in on kryo.to',
          hint: 'Hold the phone steady over the QR code kryo.to shows.',
          steps: ['Open kryo.to on the other device and choose Sign in.', 'Choose Sign in with your phone.', 'Scan the code it shows.'],
        }),
      )
      if (!code) {
        toast('That is not a kryo.to sign-in code. Scan the QR code under Sign in with your phone on kryo.to.')
        return
      }
      push({ kind: 'approve', code })
    } catch (e) {
      if (!(e instanceof ScanCancelled)) toast(e instanceof Error ? e.message : String(e))
    }
  }

  return (
    <div className="flex min-h-full flex-col">
      <PageHeader title="Settings" onBack={back} />
      <div className="grid gap-7 px-4 pb-8 pt-4">
        <Section title="This phone">
          <LinkRow icon={<Bell />} label="Notifications on this phone" hint="Downloads, chat and news, even with the app closed." onClick={() => open('phone')} />
          {/* Signed in, adult art is the account's choice: Appearance below. */}
          {signedIn ? null : <AdultArtSetting />}
          {signedIn ? null : <LinkRow icon={<Palette />} label="Appearance" hint="Design, text size, density, contrast and transparency." onClick={() => open('appearance')} />}
          <AppUpdates />
        </Section>

        <Section title="Your PC and Remote">
          <YourPc />
        </Section>

        {socialOn(me) ? (
          <Section title="Friends">
            <LinkRow icon={<MessageCircle />} label="Chat and calls" hint="Chat on this phone, read receipts, what notifications show, your microphone." onClick={() => open('chat')} />
            <SameGameSetting />
          </Section>
        ) : null}

        <Section title="Your kryo.to account">
          {signedIn ? (
            <>
              <Note>Saved to your account, so kryo.to and your other Kryoto apps follow.</Note>
              <LinkRow icon={<PenLine />} label="Edit profile" hint="Picture, banner, name, bio and who can see your profile." onClick={() => push({ kind: 'editProfile' })} />
              <LinkRow icon={<User />} label="Account" hint="Email, Discord and the die." onClick={() => open('account')} />
              <LinkRow icon={<Palette />} label="Appearance" hint="Design, text size, theme, palette, corners, motion and adult games." onClick={() => open('appearance')} />
              <LinkRow icon={<BellRing />} label="Notifications" hint="How kryo.to reaches you: on the site, by email, in a browser, on Discord." onClick={() => open('notifications')} />
              <LinkRow icon={<Shield />} label="Security" hint="Password, recovery code, signed-in devices, deleting the account." onClick={() => open('security')} />
              <LinkRow icon={<Heart />} label="Kryos and perks" hint="Claim a donation, your name on the donor board, achievements saved to your account." onClick={() => open('donations')} />
              {isTauri() ? <LinkRow icon={<QrCode />} label="Sign in on another device" hint="Scan the QR code under Sign in with your phone on kryo.to's sign-in page. Works for Kryoto Desktop too." onClick={() => void scanSignIn()} /> : null}
              <LinkRow icon={<LifeBuoy />} label="Support" hint="Get help with a game or your account, and your tickets." external onClick={() => void openExternal(`${API}/support`)} />
            </>
          ) : (
            <Block>
              <Note>Your profile, how it looks, notifications and security are on your kryo.to account.</Note>
              <Button variant="primary" onClick={signIn}>
                Sign in with kryo.to
              </Button>
            </Block>
          )}
        </Section>

        <p className="text-center text-[10px] uppercase tracking-[0.3em] text-muted-foreground">Kryoto Mobile {__APP_VERSION__}</p>
      </div>
    </div>
  )
}

/** The phone's update check (Kryoto Mobile Preview: newer Preview builds, from the `preview` pre-release). */
function AppUpdates() {
  const { toast, fail } = useApp()
  const [updating, setUpdating] = useState<string | null>(null)
  if (!isTauri()) return <Note>Installed version {__APP_VERSION__}.</Note>
  return (
    <Block>
      <div className="grid gap-0.5">
        <span className="text-xs font-bold text-foreground">App updates</span>
        <Caption>Installed version {__APP_VERSION__}</Caption>
      </div>
      <Note>Updates keep your account and PC connections.</Note>
      <Button
        disabled={!!updating}
        onClick={() => {
          setUpdating('Checking...')
          void mobileAction<{ available: boolean; version: string }>('checkUpdate')
            .then(async (u) => {
              if (!u.available) {
                toast('You have the newest version.')
                return
              }
              setUpdating(`Downloading ${u.version}...`)
              await mobileAction('installUpdate')
            })
            .catch((e: unknown) => toast(fail(e)))
            .finally(() => setUpdating(null))
        }}
      >
        <Download className="size-3" />
        {updating ?? 'Check for updates'}
      </Button>
    </Block>
  )
}

/** The linked PC, how it is reached, and Remote for the account. */
function YourPc() {
  const { links, setLinks, link, push, toast, signedIn } = useApp()
  const { state, route } = link
  const linked = !!(links.lan || links.relay)
  const pcName = links.lan?.name || links.relay?.name || ''
  // What the last answer actually came through; before the first one, what is set up.
  const how =
    state === 'offline'
      ? 'Not connected right now'
      : route === 'lan'
        ? 'Local: on this Wi-Fi'
        : route === 'relay'
          ? 'Remote: through kryo.to'
          : links.lan
            ? 'Local: on this Wi-Fi'
            : 'Remote: through kryo.to'
  return (
    <Block>
      {linked ? (
        <>
          <div className="grid gap-0.5">
            <span className="text-xs font-bold text-foreground">{pcName || 'Your PC'}</span>
            <Caption>{how}</Caption>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => push({ kind: 'connect' })}>
              Change connection
            </Button>
            <Button
              size="sm"
              variant="danger"
              onClick={() => {
                setLinks({})
                toast(`Forgot ${pcName || 'your PC'}.`, { undo: () => setLinks(links) })
              }}
            >
              Forget PC
            </Button>
          </div>
        </>
      ) : (
        <>
          <Note>No PC is connected. Connect one to send games to it and start them from here.</Note>
          <Button size="sm" onClick={() => push({ kind: 'connect' })}>
            Connect a PC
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
        <Note>What Kryoto Mobile shows on this phone, even while it is closed. Android may hold some back to save battery.</Note>
        {isTauri() ? (
          <div className="flex flex-wrap gap-2">
            {status && !status.notifications ? (
              <Button variant="primary" onClick={() => mobileAction<MobileStatus>('enable').then(setStatus).catch((e: unknown) => toast(fail(e)))}>
                Allow notifications
              </Button>
            ) : null}
            <Button onClick={() => mobileAction('settings').catch((e: unknown) => toast(fail(e)))}>
              <SettingsIcon className="size-3" />
              Android settings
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
              label={title}
            />
            {hint ? <Note>{hint}</Note> : null}
          </div>
        ))}
        {!token ? <Note>Sign in for requests, community, news and account notifications. Downloads from your PC work with Wi-Fi pairing too.</Note> : null}
      </div>
      {token ? <LinkRow label="How kryo.to reaches you" hint="On the site, by email, in a browser, on Discord: your account's notification settings." onClick={() => push({ kind: 'settings', section: 'notifications' })} /> : null}
    </>
  )
}
