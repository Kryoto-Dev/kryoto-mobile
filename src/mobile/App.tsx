import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Check, Copy, Library as LibraryIcon, MessageSquare, Store as StoreIcon, User, X } from '@/ui/pixel-icons'
import { SplashScene } from '@/boot/SplashScene'
import { useDesign } from '@/lib/design'
import { WelcomeWall } from '@/mobile/WelcomeWall'
import { ConnectFirstStart } from '@/mobile/connect'
import { KryoMark } from '@/ui/ascii/KryoMark'
import { ACTION_FAILED_EVENT, AsciiBar, Button, Caption, IconButton } from '@/ui'
import { dialogCount, floatCount, watchDialogs } from '@/ui/dialog-focus'
import { cn } from '@/lib/utils'
import { OPEN_GAME_PAGE_EVENT } from '@/lib/window'
import { ApprovePage } from '@/mobile/Approve'
import {
  groupCode,
  me as loadMe,
  openExternal,
  signOut as endSession,
  SignInExpired,
  startSignIn,
  waitForToken,
  type DeviceStart,
  type Me,
  type RemoteConsent,
} from '@/mobile/auth'
import { Boundary } from '@/mobile/Boundary'
import { App as AppContextProvider, MOBILE_CHAT_WITH, type AppContext, type Page, type ToastOptions } from '@/mobile/context'
import { CollectionPage, CollectionsPage } from '@/mobile/Collections'
import { revealSetting, SETTING_PLACE, type MobileSetting } from '@/mobile/settings-links'
import { SettingsPage } from '@/mobile/Settings'
import { EditProfile } from '@/mobile/account/EditProfile'
import { openCount } from '@/mobile/Downloads'
import { GamePage } from '@/mobile/GamePage'
import { RequestsPage } from '@/mobile/Requests'
import { remoteConsent, setRemoteConsent, useLibraryLink } from '@/mobile/link'
import { ConnectPage, Library, LibraryGamePage } from '@/mobile/Library'
import { ApiError, request } from '@/mobile/net'
import { API, socialOn } from '@/mobile/auth'
import { syncEmojiUsage } from '@/rich/emoji-usage'
import { Profile } from '@/mobile/Profile'
import { clock } from '@/mobile/format'
import { Block, CountBadge, Note, Toast, type ToastMessage } from '@/mobile/parts'
import { applyLook } from '@/mobile/look'
import { followAccount } from '@/mobile/adult'
import { DesignNotice, followAccount as followDesign } from '@/mobile/design'
import { store, type Links } from '@/mobile/storage'
import { Store } from '@/mobile/Store'
import { NotificationsPage, UpdatePrompt } from '@/mobile/Notifications'
// Friends and chat (the encrypted engine, its screens, calls) load the first
// time they are used: a guest, or an account without them, never parses them.
const loadChat = () => import('@/mobile/Chat')
import { SitesScreen } from '@/mobile/SitesScreen'
import { FLUXER_APP, openSite, useSitesState, useSitesSync } from '@/mobile/sites'
const ChatsTab = lazy(() => loadChat().then((m) => ({ default: m.ChatsTab })))
const ChatRuntime = lazy(() => loadChat().then((m) => ({ default: m.ChatRuntime })))
const endChat = () => void loadChat().then((m) => m.endChat())
import { useMobileNotifications } from '@/mobile/platform'
import { afterBackSettles, holdBack, useBackCloses } from '@/mobile/parts'
import { flushQueuedReports, PreviewReportButton } from '@/mobile/PreviewReport'
import { PreviewPill, PreviewSheet, usePreviewRound } from '@/mobile/PreviewWelcome'
import { IS_PREVIEW_BUILD } from '@/lib/endpoint'
import { languageInfo } from '@/i18n/languages'
import { I18nProvider, useLanguage } from '@/mobile/i18n'
import { wordsOf } from '@/mobile/said'
import { useT } from '@/i18n'
import { useTabsFit } from '@/mobile/tabs-fit'

type Phase = 'splash' | 'welcome' | 'main'
type Tab = 'store' | 'library' | 'chats' | 'profile'

/** What a tab's count means, for screen readers: message keys. */
const BADGE_LABEL: Partial<Record<Tab, string>> = {
  chats: 'mobile.app.unread',
  library: 'mobile.app.downloadsRunning',
  profile: 'mobile.app.newNotifications',
}

/** The tabs, in Kryoto's canonical names (UX-AUDIT-TRACKER.md): Browse is the catalog, Library the PC's games, Friends the people and their chats. */
/** The open tab's icon is its filled picture where the icon set has one (Friends, Profile). */
/** `label` is a message key (src/i18n/messages/en/shell.json). */
const ALL_TABS: { id: Tab; label: string; icon: (open: boolean) => ReactNode }[] = [
  { id: 'store', label: 'shell.tab.browse', icon: () => <StoreIcon className="size-3.5 shrink-0" /> },
  { id: 'library', label: 'shell.tab.library', icon: () => <LibraryIcon className="size-3.5 shrink-0" /> },
  { id: 'chats', label: 'shell.tab.friends', icon: (open) => <MessageSquare className={cn('size-3.5 shrink-0', open && 'fill-current')} /> },
  { id: 'profile', label: 'shell.tab.profile', icon: (open) => <User className={cn('size-3.5 shrink-0', open && 'fill-current')} /> },
]

/** How often the unread count is asked for while the app is open. */
const UNREAD_POLL_MS = 60_000

export function App() {
  const [phase, setPhase] = useState<Phase>('splash')
  const [token, setToken] = useState<string | null>(store.token)
  const [me, setMe] = useState<Me | null>(null)
  const [links, setLinksState] = useState<Links>(store.link)
  const [signingIn, setSigningIn] = useState(false)
  // Kryoto Mobile Preview: what it is, once per install and per round, and from its pill.
  const preview = usePreviewRound(token)
  const [aboutPreview, setAboutPreview] = useState(false)
  // Reports made while signed out go once there is an account (PreviewReport.tsx).
  useEffect(() => {
    if (IS_PREVIEW_BUILD && token) void flushQueuedReports(token)
  }, [token])
  const [tab, setTab] = useState<Tab>('store')
  const [downloadsRequest, setDownloadsRequest] = useState(0)
  const [stack, setStack] = useState<Page[]>([])
  const [message, setMessage] = useState<ToastMessage | null>(null)
  const [slide, setSlide] = useState(28)
  // A conversation fills the screen: the tab bar goes, and Back returns to the list.
  const [closeConversation, setCloseConversation] = useState<(() => void) | null>(null)
  const onConversation = useCallback((close: (() => void) | null) => setCloseConversation(() => close), [])
  useBackCloses(!!closeConversation, () => closeConversation?.())
  // A dialog (chat's settings, Add a friend), an open list or the emoji picker goes the way Escape takes it; with none of this, Back left the app.
  // Its history entry is held the moment one opens, not after App renders again:
  // a Back pressed in between closed the page under the list (CI on 0.4.0).
  // Each change holds a fresh entry, so after Back closes the top one, Back closes the next.
  useEffect(() => {
    const escape = () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    let open = 0
    let release: (() => void) | null = null
    const follow = () => {
      const now = dialogCount() + floatCount()
      if (now === open) return
      open = now
      release?.()
      release = now > 0 ? holdBack(escape) : null
    }
    follow()
    const stop = watchDialogs(follow)
    return () => {
      stop()
      release?.()
    }
  }, [])
  const [chatUnread, setChatUnread] = useState(0)
  const social = socialOn(me)
  // Pinned sites and Fluxer as the chat follow the account (src/mobile/sites.ts).
  useSitesSync(token)
  const fluxerChat = useSitesState().chatProvider === 'fluxer'
  // A notification about a Kryoto message, or Message on a player, is a
  // conversation only Kryoto's own chat has: that one opens, whichever is chosen.
  const [kryotoChat, setKryotoChat] = useState(false)
  const showFluxer = fluxerChat && !(kryotoChat && social)
  // Kryoto in the account's language (src/mobile/i18n.tsx): English until its `languages` flag is on.
  const i18n = useLanguage(token, me)
  // For words said outside a render (a toast, a failure): the language of now.
  const sayRef = useRef(i18n.t)
  sayRef.current = i18n.t
  // The emoji picker's "Frequently used" row follows the account (src/rich/emoji-usage.ts).
  const usageAccount = token && me ? me.username : null
  useEffect(() => {
    syncEmojiUsage(
      usageAccount && token
        ? {
            load: () => request<{ tally?: Record<string, number> }>(`${API}/api/account/emoji-usage`, { token }).then((r) => r.json.tally ?? null),
            save: (tally) => request(`${API}/api/account/emoji-usage`, { method: 'PUT', token, body: { tally } }),
          }
        : null,
    )
  }, [usageAccount, token])
  const TABS = useMemo(() => ALL_TABS.filter((t) => t.id !== 'chats' || social || fluxerChat), [social, fluxerChat])
  const tabbar = useTabsFit(`${i18n.language} ${TABS.length}`)
  // Once Chats has been opened here it starts with the app, so messages count and calls ring.
  const [chatOpened, setChatOpened] = useState(store.chatHere)
  const depth = useRef(0)
  /** The opening has run once: Welcome after a sign-out shows the mark settled. */
  const played = useRef(false)
  const toastTimer = useRef(0)
  const tokenRef = useRef(token)
  tokenRef.current = token

  // The setting a toast can open; filled in below, once openTab exists.
  const openSettingRef = useRef<(where: MobileSetting) => void>(() => {})
  const toast = useCallback((text: string, options?: ToastOptions) => {
    window.clearTimeout(toastTimer.current)
    const setting = options?.setting
    setMessage({ text, undo: options?.undo, open: setting ? () => openSettingRef.current(setting) : undefined })
    // With an Undo, long enough to reach it with a thumb.
    toastTimer.current = window.setTimeout(() => setMessage(null), options?.undo ? 8000 : 4000)
  }, [])
  const dismissToast = useCallback(() => {
    window.clearTimeout(toastTimer.current)
    setMessage(null)
  }, [])

  /** The token is no longer good: forget it and start over at Welcome. */
  const signedOut = useCallback(() => {
    store.setToken(null)
    setToken(null)
    setMe(null)
    setPhase((p) => (p === 'splash' ? p : 'welcome'))
  }, [])

  const fail = useCallback(
    (e: unknown) => {
      if (e instanceof ApiError && e.status === 401 && tokenRef.current) signedOut()
      return wordsOf(sayRef.current, e)
    },
    [signedOut],
  )

  // A pressed button's work failed and nothing else caught it.
  useEffect(() => {
    const failed = (e: Event) => toast(fail((e as CustomEvent<unknown>).detail))
    window.addEventListener(ACTION_FAILED_EVENT, failed)
    return () => window.removeEventListener(ACTION_FAILED_EVENT, failed)
  }, [toast, fail])

  const setLinks = useCallback((next: Links) => {
    store.setLink(next)
    if (!next.lan && !next.relay) store.setSnapshot(null)
    setLinksState(next)
  }, [])

  const linksRef = useRef(links)
  linksRef.current = links
  const dropRelay = useCallback(() => {
    const cur = linksRef.current
    if (cur.relay) setLinks({ ...cur, relay: undefined })
  }, [setLinks])

  // Remote (kryo.to lib/remote-consent.ts) is the account's own answer, off
  // until it is turned on. Off, the PC is reached on its Wi-Fi only: the
  // kryo.to link is left out of polling and of the native notifier.
  const [remote, setRemoteState] = useState<RemoteConsent | null>(null)
  useEffect(() => setRemoteState(me ? (me.remote ?? { enabled: false, decided: false }) : null), [me])
  useEffect(() => {
    if (!token) return
    // Back in front: it may have changed on another device.
    const again = () => {
      if (document.visibilityState === 'visible') void remoteConsent(token).then(setRemoteState).catch(() => {})
    }
    document.addEventListener('visibilitychange', again)
    return () => document.removeEventListener('visibilitychange', again)
  }, [token])
  const remoteOn = !!token && remote?.enabled === true
  const remoteOff = useCallback(() => setRemoteState((r) => ({ ...(r ?? {}), enabled: false, decided: true })), [])
  const saveRemote = useCallback(
    async (enabled: boolean) => {
      if (!token) return
      if (!enabled) remoteOff()
      setRemoteState(await setRemoteConsent(token, enabled))
    },
    [token, remoteOff],
  )
  const liveLinks = useMemo<Links>(() => (remoteOn ? links : { lan: links.lan }), [remoteOn, links])

  const link = useLibraryLink(token, liveLinks, toast, sayRef, signedOut, dropRelay, remoteOff)
  useMobileNotifications(token, liveLinks, link.snapshot, toast, sayRef)

  // A phone linked to a PC looks like it: the palette, corners, typeface and
  // theme Kryoto Desktop is using now. The last one sent is kept for the next start.
  // Adult art follows the account's blur (kryo.to Settings > Appearance), a guest's own switch otherwise.
  useEffect(() => followAccount(token, me), [token, me])
  // So do the design and its options (design.tsx): the account's choice wins and is kept here.
  useEffect(() => followDesign(token, me), [token, me])

  const pcLook = link.snapshot?.look
  useEffect(() => {
    const look = pcLook ?? store.look()
    if (look) applyLook(look)
    if (pcLook) store.setLook(pcLook)
  }, [pcLook])

  useEffect(() => {
    if (!token) return
    let current = true
    let timer = 0
    let wait = 5_000
    // A phone often starts on a bad connection: keep asking, or Chats and the
    // account stay missing until the app is opened again.
    const load = () => {
      window.clearTimeout(timer)
      loadMe(token)
        .then((user) => {
          if (!current) return
          if (user) setMe(user)
          else signedOut()
        })
        .catch((e: unknown) => {
          if (!current) return
          void fail(e)
          timer = window.setTimeout(load, wait)
          wait = Math.min(wait * 2, 60_000)
        })
    }
    load()
    window.addEventListener('online', load)
    return () => {
      current = false
      window.clearTimeout(timer)
      window.removeEventListener('online', load)
    }
  }, [token, signedOut, fail])

  const reloadMe = useCallback(async () => {
    const t = tokenRef.current
    if (!t) return
    const user = await loadMe(t)
    if (user) setMe(user)
    else signedOut()
  }, [signedOut])

  // Unread kryo.to notifications, for the Profile tab's badge and its Notifications row.
  const [unread, setUnread] = useState(0)
  useEffect(() => {
    if (!token) {
      setUnread(0)
      return
    }
    let current = true
    const ask = () => {
      if (document.visibilityState !== 'visible') return
      void request<{ unreadCount?: number }>(`${API}/api/notifications?limit=1`, { token, timeoutMs: 8_000 })
        .then(({ json }) => current && typeof json.unreadCount === 'number' && setUnread(json.unreadCount))
        .catch(() => {})
    }
    ask()
    const timer = window.setInterval(ask, UNREAD_POLL_MS)
    document.addEventListener('visibilitychange', ask)
    return () => {
      current = false
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', ask)
    }
  }, [token])

  // Android's back button is `history.back()`: one pushed page per history
  // entry, and one for the sign-in screen, so Back closes it rather than the app.
  const signingRef = useRef(false)
  useEffect(() => {
    const onPop = (e: PopStateEvent) => {
      const state: unknown = e.state
      // A sheet over the sign-in (the Preview's report) going leaves the sign-in's own entry on top: it stays.
      if (signingRef.current && !(state && typeof state === 'object' && 'ksignin' in state)) {
        signingRef.current = false
        setSigningIn(false)
      }
      const d = state && typeof state === 'object' && 'kdepth' in state && typeof state.kdepth === 'number' ? state.kdepth : 0
      depth.current = d
      setStack((cur) => cur.slice(0, d))
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  // History entries go on once a closed layer's are taken back (parts.tsx afterBackSettles).
  const openSignIn = useCallback(() => {
    afterBackSettles(() => {
      if (signingRef.current) return
      signingRef.current = true
      history.pushState({ kdepth: depth.current, ksignin: true }, '')
      setSigningIn(true)
    })
  }, [])
  /** Takes the sign-in's history entry back off; the pop closes it. */
  const closeSignIn = useCallback(() => {
    if (signingRef.current) history.back()
  }, [])

  const push = useCallback((page: Page) => {
    afterBackSettles(() => {
      depth.current += 1
      history.pushState({ kdepth: depth.current }, '')
      setStack((cur) => [...cur, page])
    })
  }, [])
  const back = useCallback(() => history.back(), [])
  useEffect(() => {
    const opened = (e: Event) => {
      const target = (e as CustomEvent<string>).detail
      if (target === 'downloads') {
        if (depth.current > 0) history.go(-depth.current)
        depth.current = 0
        setTab('library')
        setStack([])
        setDownloadsRequest((n) => n + 1)
      } else if (target === 'chats') {
        if (depth.current > 0) history.go(-depth.current)
        depth.current = 0
        setChatOpened(true)
        setKryotoChat(true)
        setTab('chats')
        setStack([])
      } else if (target === 'notifications') push({ kind: 'notifications' })
    }
    window.addEventListener('mobile-notification-open', opened)
    return () => window.removeEventListener('mobile-notification-open', opened)
  }, [push])
  // Message from a game's Players (mobile/players.tsx): the Chats tab, on that conversation.
  const [chatWith, setChatWith] = useState<{ username: string; at: number } | null>(null)
  useEffect(() => {
    const open = (e: Event) => {
      const username = (e as CustomEvent<string>).detail
      if (typeof username !== 'string' || !username) return
      if (depth.current > 0) history.go(-depth.current)
      depth.current = 0
      setStack([])
      setChatOpened(true)
      setKryotoChat(true)
      setTab('chats')
      setChatWith({ username, at: Date.now() })
    }
    window.addEventListener(MOBILE_CHAT_WITH, open)
    return () => window.removeEventListener(MOBILE_CHAT_WITH, open)
  }, [])
  // A game mention or a link to a game in text (lib/window.ts): its page here, not in the browser.
  useEffect(() => {
    const game = (e: Event) => {
      const slug = (e as CustomEvent<string>).detail
      if (typeof slug !== 'string' || !slug) return
      e.preventDefault()
      push({ kind: 'game', slug })
    }
    window.addEventListener(OPEN_GAME_PAGE_EVENT, game)
    return () => window.removeEventListener(OPEN_GAME_PAGE_EVENT, game)
  }, [push])
  const openTab = (next: Tab) => {
    if (next !== tab) setSlide(TABS.findIndex((t) => t.id === next) > TABS.findIndex((t) => t.id === tab) ? 28 : -28)
    if (depth.current > 0) history.go(-depth.current)
    depth.current = 0
    setStack([])
    setTab(next)
    if (next !== 'chats') return
    setKryotoChat(false)
    // One tap to Fluxer; its page stays under it for the way back.
    if (fluxerChat) openSite(FLUXER_APP)
    else setChatOpened(true)
  }
  openSettingRef.current = (where: MobileSetting) => {
    const place = SETTING_PLACE[where]
    const go = () => {
      push({ kind: 'settings' })
      if (place.section) push({ kind: 'settings', section: place.section })
      revealSetting(place.anchor)
    }
    // Opening the tab takes the open pages off through history: Settings goes on once that has happened.
    const deep = depth.current > 0
    openTab('profile')
    if (deep) window.addEventListener('popstate', () => window.setTimeout(go, 0), { once: true })
    else go()
  }

  // Download pressed with no PC linked: Connect opens over the game's page; once a PC
  // is connected (Connect goes back by itself), the download goes, and the game's
  // page is where the player is. Backing out of Connect drops it.
  const [pendingSend, setPendingSend] = useState<string | null>(null)
  const connectThenSend = useCallback(
    (slug: string) => {
      setPendingSend(slug)
      push({ kind: 'connect', send: slug })
    },
    [push],
  )
  const connected = !!(liveLinks.lan || liveLinks.relay)
  useEffect(() => {
    if (!pendingSend || stack.some((p) => p.kind === 'connect')) return
    const slug = pendingSend
    setPendingSend(null)
    if (connected) void link.download(slug)
  }, [pendingSend, stack, connected, link])

  const context = useMemo<AppContext>(
    () => ({
      token,
      me,
      signedIn: !!token,
      links,
      setLinks,
      link,
      push,
      back,
      toast,
      signIn: openSignIn,
      signOut: () => {
        void endSession(token).finally(endChat)
        setToken(null)
        setMe(null)
        setPhase('welcome')
        if (links.relay) setLinks({ ...links, relay: undefined })
      },
      fail,
      remote,
      setRemote: saveRemote,
      remoteWasOff: remoteOff,
      reloadMe,
      unread,
      setUnread,
      connectThenSend,
    }),
    [token, me, links, setLinks, link, push, back, toast, fail, openSignIn, remote, saveRemote, remoteOff, reloadMe, unread, connectThenSend],
  )

  const page = stack[stack.length - 1]
  // What waits behind each tab: messages, downloads running on the PC, unread notifications.
  const badges: Partial<Record<Tab, number>> = {
    chats: fluxerChat ? 0 : chatUnread,
    library: openCount(link.snapshot?.downloads ?? []),
    profile: unread,
  }
  return (
    <I18nProvider value={i18n}>
    <AppContextProvider.Provider value={context}>
      <main className="relative h-full overflow-hidden bg-background text-foreground">
        {phase !== 'main' ? (
          // One element for the opening and Welcome, so the logo the opening
          // settles on stays exactly where it is while the buttons come in.
          <Intro
            welcome={phase === 'welcome'}
            played={played.current}
            onRevealed={() => {
              played.current = true
              if (store.token() || store.guest()) window.setTimeout(() => setPhase('main'), 700)
              else setPhase('welcome')
            }}
            onSignIn={openSignIn}
            onGuest={() => {
              store.setGuest(true)
              setPhase('main')
            }}
          />
        ) : (
          <>
            {TABS.map((t) =>
              t.id === 'chats' ? (
                <div
                  key={t.id}
                  style={{ '--kryo-slide': `${slide}px` } as CSSProperties}
                  className={cn(
                    'absolute inset-0 flex flex-col pt-[var(--sat)]',
                    closeConversation ? 'z-[45] bg-background pb-[var(--sab)]' : 'z-0 pb-[calc(var(--sab)+5rem)]',
                    tab === t.id ? 'kryo-slide' : 'hidden',
                  )}
                >
                  {showFluxer ? (
                    <div className="min-h-0 grow overflow-y-auto overscroll-contain">
                      <Boundary>
                        <SitesScreen fluxerChat />
                      </Boundary>
                    </div>
                  ) : chatOpened ? (
                    <Boundary>
                      <Suspense fallback={null}>
                        <ChatsTab onConversation={onConversation} chatWith={chatWith} />
                      </Suspense>
                    </Boundary>
                  ) : null}
                </div>
              ) : (
                <div
                  key={t.id}
                  style={{ '--kryo-slide': `${slide}px` } as CSSProperties}
                  className={cn('absolute inset-0 z-0 overflow-y-auto overscroll-contain pb-28', tab === t.id ? 'kryo-slide' : 'hidden')}
                >
                  <Boundary>{t.id === 'store' ? <Store /> : t.id === 'library' ? <Library downloadsRequest={downloadsRequest} /> : <Profile />}</Boundary>
                </div>
              ),
            )}
            {social && chatOpened ? (
              <Boundary quiet>
                <Suspense fallback={null}>
                  <ChatRuntime showing={tab === 'chats' && !page && !showFluxer} onUnread={setChatUnread} />
                </Suspense>
              </Boundary>
            ) : null}
            {page ? (
              <div key={stack.length} style={{ '--kryo-slide': '40px' } as CSSProperties} className="kryo-slide absolute inset-0 z-20 overflow-y-auto overscroll-contain bg-background pb-28">
                <Boundary onBack={back}>
                {page.kind === 'game' ? (
                  <GamePage slug={page.slug} />
                ) : page.kind === 'lib' ? (
                  <LibraryGamePage id={page.id} />
                ) : page.kind === 'approve' ? (
                  <ApprovePage code={page.code} />
                ) : page.kind === 'notifications' ? (
                  <NotificationsPage />
                ) : page.kind === 'collections' ? (
                  <CollectionsPage />
                ) : page.kind === 'collection' ? (
                  <CollectionPage id={page.id} />
                ) : page.kind === 'settings' ? (
                  <SettingsPage section={page.section} />
                ) : page.kind === 'editProfile' ? (
                  <EditProfile />
                ) : page.kind === 'requests' ? (
                  <RequestsPage q={page.q} update={page.update} pick={page.pick} />
                ) : page.kind === 'sites' ? (
                  <SitesScreen />
                ) : (
                  <ConnectPage sending={!!page.send} />
                )}
                </Boundary>
              </div>
            ) : null}
            {/* The status bar's strip is solid, so nothing scrolls into view above a sticky header; the gesture bar's strip fades. */}
            <div aria-hidden className="pointer-events-none fixed inset-x-0 top-0 z-[35] h-[var(--sat)] bg-background" />
            <div aria-hidden className="m-bottom-glass m-bottom-bar pointer-events-none fixed inset-x-0 bottom-0 z-[35] h-[calc(var(--sab)+6rem)]" />
            {/* Kryoto Mobile Preview only (src/lib/endpoint.ts IS_PREVIEW_BUILD). */}
            <PreviewPill onOpen={() => setAboutPreview(true)} />
            <PreviewReportButton token={token} page={page ? page.kind : tab} username={me?.username ?? null} />
            <nav aria-label={i18n.t('shell.main')} className="m-bottom-bar pointer-events-none fixed inset-x-0 bottom-0 z-40 grid justify-items-center px-4 pb-[calc(var(--sab)+0.75rem)]">
              <div ref={tabbar} className="m-tabbar k-dock kryo-pill pointer-events-auto relative grid w-full max-w-sm gap-1 border border-border bg-card p-1 shadow-2xl shadow-black/15 dark:shadow-black/60" style={{ gridTemplateColumns: `repeat(${TABS.length}, minmax(0, 1fr))` }}>
                <span
                  aria-hidden
                  className="m-tabbar__ink kryo-pill absolute inset-y-1 start-1 bg-primary transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]"
                  style={{ width: `calc((100% - ${0.5 + 0.25 * (TABS.length - 1)}rem) / ${TABS.length})`, transform: `translateX(calc(${TABS.findIndex((t) => t.id === tab) * (languageInfo(i18n.language)?.dir === 'rtl' ? -1 : 1)} * (100% + 0.25rem)))` }}
                />
                {TABS.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    aria-current={tab === t.id ? 'page' : undefined}
                    onClick={() => openTab(t.id)}
                    className={cn(
                      'm-tab kryo-pill relative z-10 flex h-10 items-center justify-center gap-1.5 font-bold uppercase transition-colors duration-300',
                      TABS.length > 3 ? 'text-[10px] tracking-wider' : 'text-[11px] tracking-[0.2em]',
                      tab === t.id ? 'text-primary-foreground' : 'text-muted-foreground',
                    )}
                  >
                    {t.icon(tab === t.id)}
                    <span className="m-tab__name min-w-0 whitespace-nowrap leading-tight">{i18n.t(t.label)}</span>
                    {/* Over the corner, so a count never pushes the name onto two lines. */}
                    {badges[t.id] ? <CountBadge count={badges[t.id]!} label={BADGE_LABEL[t.id] ? i18n.t(BADGE_LABEL[t.id]!, { count: badges[t.id]! }) : undefined} className="absolute -top-1 right-1 ring-2 ring-background" /> : null}
                  </button>
                ))}
              </div>
            </nav>
          </>
        )}
        {signingIn ? (
          <SignIn
            onCancel={closeSignIn}
            onToken={(t) => {
              store.setToken(t)
              store.setGuest(false)
              setToken(t)
              closeSignIn()
              setPhase('main')
            }}
          />
        ) : null}
        {/* Before the app opens (the welcome, sign-in) Report is there too: sign-in is what breaks most.
            On the welcome they sit at the top, so they cover none of its buttons (Continue, Continue as guest). */}
        {IS_PREVIEW_BUILD && (phase === 'welcome' || signingIn) ? (
          <div className="relative z-[80]">
            <PreviewPill onOpen={() => setAboutPreview(true)} top={!signingIn} />
            <PreviewReportButton token={token} page={signingIn ? 'sign-in' : 'welcome'} username={me?.username ?? null} top={!signingIn} />
          </div>
        ) : null}
        {IS_PREVIEW_BUILD && (aboutPreview || (preview.due && (phase === 'main' || phase === 'welcome') && !signingIn)) ? (
          <PreviewSheet
            round={preview.round}
            onClose={() => {
              preview.dismiss()
              setAboutPreview(false)
            }}
          />
        ) : null}
        <Toast message={message} onDone={dismissToast} />
        {phase === 'main' ? <UpdatePrompt /> : null}
        <DesignNotice ready={phase === 'main' && !signingIn} me={me} />
      </main>
    </AppContextProvider.Provider>
    </I18nProvider>
  )
}


/**
 * The opening, then either the loading bar (a session or guest to go back to)
 * or Welcome's two buttons. The canvas is never swapped out, so the logo it
 * settles on does not move when the buttons arrive; they come in under it.
 */
function Intro({
  welcome,
  played,
  onRevealed,
  onSignIn,
  onGuest,
}: {
  welcome: boolean
  /** Shown before (Welcome after signing out): draw the mark settled, no opening. */
  played: boolean
  onRevealed: () => void
  onSignIn: () => void
  onGuest: () => void
}) {
  const t = useT()
  const design = useDesign()
  const [lit, setLit] = useState(false)
  // The first start asks How Kryoto connects once, before Sign in (connect.tsx);
  // an install from before it was given its choice already (storage.ts).
  const [connectChosen, setConnectChosen] = useState(store.connectChosen)
  return (
    <div className="absolute inset-0 overflow-hidden bg-background text-foreground">
      <SplashScene
        settled={played}
        className="h-full w-full text-foreground"
        onRevealed={() => {
          setLit(true)
          onRevealed()
        }}
      />
      {lit && welcome && design === 'shelf' ? <WelcomeWall /> : null}
      {lit && welcome && !connectChosen ? (
        <div className="kryo-in absolute inset-x-0 bottom-[calc(var(--sab)+3.25rem)] grid justify-items-center px-4">
          <ConnectFirstStart onDone={() => setConnectChosen(true)} />
        </div>
      ) : lit && welcome ? (
        <div className="kryo-in absolute inset-x-0 bottom-[calc(var(--sab)+3.25rem)] grid justify-items-center gap-3 px-8">
          <div className="grid w-full max-w-xs gap-3">
            <Button variant="primary" size="lg" onClick={onSignIn}>
              {t('chat.web.signIn')}
            </Button>
            <Button size="lg" onClick={onGuest}>
              {t('mobile.app.continueAsGuest')}
            </Button>
          </div>
        </div>
      ) : lit ? (
        <div className="kryo-in pointer-events-none absolute inset-x-0 bottom-[calc(var(--sab)+5rem)] grid place-items-center">
          <AsciiBar fraction={null} cells={16} showPct={false} className="text-foreground/60" />
        </div>
      ) : null}
      {lit ? (
        <p
          className="kryo-in pointer-events-none absolute inset-x-0 bottom-[calc(var(--sab)+1.25rem)] flex items-center justify-center gap-2.5 text-center text-[10px] uppercase tracking-[0.3em] text-muted-foreground"
          style={{ animationDelay: '120ms' }}
        >
          <KryoMark className="h-3.5" />
          Kryoto Mobile {__APP_VERSION__}
        </p>
      ) : null}
    </div>
  )
}

/** A new code is fetched by itself this many times when one runs out unused. */
const RENEWALS = 3

/**
 * kryo.to's device sign-in: approve this phone on kryo.to. In this phone's
 * browser if it is signed in there; else by scanning the QR code with another
 * phone or tablet that is (the same QR the site's "Sign in with your phone"
 * uses), or by typing the code at kryo.to/link on a computer.
 */
function SignIn({ onToken, onCancel }: { onToken: (token: string) => void; onCancel: () => void }) {
  const t = useT()
  const [start, setStart] = useState<DeviceStart | null>(null)
  const [qr, setQr] = useState<string | null>(null)
  const [error, setError] = useState<unknown>(null)
  const [attempt, setAttempt] = useState(0)
  const [copied, setCopied] = useState(false)
  const [deadline, setDeadline] = useState(0)
  const [now, setNow] = useState(() => Date.now())
  const renewals = useRef(0)

  useEffect(() => {
    let cancelled = false
    setStart(null)
    setQr(null)
    setError(null)
    startSignIn()
      .then(async (s) => {
        if (cancelled) return
        setStart(s)
        setDeadline(Date.now() + s.expires_in * 1000)
        // Black on white whatever the theme: a scanner wants contrast it knows.
        // The encoder loads with this screen, not with the app.
        import('qrcode')
          .then(({ toString }) => toString(s.verification_uri_complete, { type: 'svg', margin: 3, errorCorrectionLevel: 'M', color: { dark: '#000000', light: '#ffffff' } }))
          .then((svg) => !cancelled && setQr(svg))
          .catch(() => {})
        try {
          const token = await waitForToken(s, () => cancelled)
          if (!cancelled) onToken(token)
        } catch (e) {
          if (cancelled) return
          if (e instanceof SignInExpired && renewals.current < RENEWALS) {
            renewals.current += 1
            setAttempt((n) => n + 1)
            return
          }
          throw e
        }
      })
      .catch((e: unknown) => !cancelled && setError(e))
    return () => {
      cancelled = true
    }
    // onToken is rebuilt each render; the sign-in only restarts on Retry or a renewal.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt])

  useEffect(() => {
    if (!start) return
    const tick = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(tick)
  }, [start])

  const copy = () => {
    if (!start) return
    navigator.clipboard
      .writeText(groupCode(start.user_code))
      .then(() => {
        setCopied(true)
        window.setTimeout(() => setCopied(false), 1800)
      })
      .catch(() => {})
  }
  const left = Math.max(0, Math.ceil((deadline - now) / 1000))
  const site = start ? start.verification_uri.replace(/^https?:\/\//, '') : 'kryo.to/link'

  return (
    <div className="kryo-fade absolute inset-0 z-[70] overflow-y-auto overscroll-contain bg-background pb-[calc(var(--sab)+1.5rem)] pt-[var(--sat)]">
      <header className="flex h-14 items-center gap-3 px-4">
        <span className="grow text-xs font-bold uppercase tracking-[0.2em] text-foreground">{t('chat.web.signIn')}</span>
        <IconButton label={t('common.cancel')} onClick={onCancel}>
          <X className="size-4" />
        </IconButton>
      </header>
      <div className="mx-auto grid w-full max-w-sm gap-4 px-5 pt-2">
        {error ? (
          <div className="grid justify-items-center gap-4 py-16 text-center">
            <Note className="max-w-xs text-destructive">{wordsOf(t, error)}</Note>
            <div className="flex gap-2">
              <Button
                variant="primary"
                onClick={() => {
                  renewals.current = 0
                  setAttempt((n) => n + 1)
                }}
              >
                {t('mobile.downloads.retry')}
              </Button>
              <Button onClick={onCancel}>{t('common.cancel')}</Button>
            </div>
          </div>
        ) : !start ? (
          <div className="grid justify-items-center gap-3 py-24">
            <AsciiBar fraction={null} cells={16} showPct={false} className="text-muted-foreground" />
            <Caption>{t('mobile.app.gettingACode')}</Caption>
          </div>
        ) : (
          <>
            <Block title={t('mobile.app.onThisPhone')}>
              <Note>{t('mobile.app.signedInToKryoTo')}</Note>
              <Button variant="primary" size="lg" onClick={() => void openExternal(start.verification_uri_complete)}>
                {t('mobile.app.openKryoTo')}
              </Button>
            </Block>

            <Block title={t('mobile.app.fromAnotherDevice')} className="justify-items-center text-center">
              <div className="kryo-radius w-48 overflow-hidden bg-white p-1.5" aria-label={t('mobile.app.qrCodeForThisSign')}>
                {qr ? <div className="[&>svg]:block [&>svg]:h-auto [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: qr }} /> : <div className="aspect-square" />}
              </div>
              <Note className="max-w-xs">{t('mobile.app.scanItWithAPhone', { site })}</Note>
              <button type="button" onClick={copy} className="kryo-pill flex items-center gap-2 border border-border px-4 py-2" aria-label={t('mobile.app.copyTheCode')}>
                <span className="kryo-ascii-art select-text text-2xl font-bold tracking-[0.2em] text-foreground">{groupCode(start.user_code)}</span>
                {copied ? <Check className="size-4 text-success" /> : <Copy className="size-4 text-muted-foreground" />}
              </button>
              <Caption className="tabular-nums">
                {left > 0 ? t('mobile.app.expiresInLeft', { left: clock(left) }) : t('mobile.app.gettingANewCode')}
              </Caption>
            </Block>

            <div className="grid justify-items-center gap-2 pt-2" role="status">
              <AsciiBar fraction={null} cells={16} showPct={false} className="text-muted-foreground" />
              <Caption>{t('mobile.app.waitingForApproval')}</Caption>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
