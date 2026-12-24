import { useEffect, useMemo, useRef } from 'react'
import type { Account } from '@/hooks/useAccount'
import { friendName, useFriends } from '@/hooks/useFriends'
import { useSocialBadge } from '@/hooks/useSocialBadge'
import { CallOverlay } from '@/friends/CallOverlay'
import { FriendsPage } from '@/friends/FriendsPage'
import { ChatSettingsPanel } from '@/friends/ChatSettings'
import { on, useWebBackend } from '@/lib/bridge'
import { nameThisDevice, startActiveBeacon, useChatStatus, type ChatMessage } from '@/lib/chat'
import { API, openExternal, siteUrl, type Me } from '@/mobile/auth'
import { useApp } from '@/mobile/context'
import { scanQr, ScanCancelled } from '@/mobile/scan'
import { store } from '@/mobile/storage'
import { createBackend } from '@/web/backend'
import { useT } from '@/i18n'
import { wordsOf } from '@/mobile/said'
import type { Translator } from '@/i18n/core'

/**
 * Friends and chat in the app itself: the same screens as Kryoto Desktop and
 * the web chat (src/friends), and the same end-to-end encrypted engine
 * (src/web, km-core in WebAssembly), running in this app with nothing framed.
 * The keys and messages stay in the app's own storage. A narrow page shows the
 * list, then one conversation at a time.
 */

let installed: string | null = null

/** One engine (one gateway connection) per sign-in, StrictMode or not. */
function install(token: string, userId: string, onSignedOut: () => void) {
  if (installed === `${userId}:${token}`) return
  installed = `${userId}:${token}`
  nameThisDevice('phone')
  // Chat removed from this phone: the app stays signed in, and chat starts over.
  useWebBackend(createBackend(token, userId, onSignedOut, () => window.location.reload()))
}

/** Signing out ends the engine with the page: its connection and keys in memory go with it. */
export function endChat() {
  if (installed) window.location.reload()
}

/**
 * The text behind a link QR: the recovery code itself, never a link (a secret
 * in an address ends up in histories and logs). Groups of four stay as they are.
 */
function linkCode(scanned: string): string {
  return scanned.trim().replace(/\s+/g, '').toUpperCase()
}

/** The camera, for a phone linking this account's chat identity from another device. */
function scanLinkCode(t: Translator['t']): Promise<string | null> {
  return scanQr({
    t,
    title: t('mobile.chat.linkYourChats'),
    hint: t('mobile.chat.scanHint'),
    steps: [t('mobile.chat.scanStep1'), t('mobile.chat.scanStep2'), t('mobile.settings.scanTheCodeItShows')],
  }).then(linkCode).catch((e: unknown) => {
    if (e instanceof ScanCancelled) return null
    // The shared dialog shows the failure as it comes.
    throw new Error(wordsOf(t, e))
  })
}

function accountOf(me: Me): Account {
  const f = me.features ?? {}
  return {
    username: me.username,
    displayName: me.displayName,
    avatarUrl: siteUrl(me.avatarUrl),
    supporter: me.isSupporter,
    rank: me.donationTier ?? null,
    chat: !!f.chat && !!f.chat_web,
    friends: !!f.friends,
    groups: !!f.chat_groups,
    room: !!f.chat_room,
    voice: !!f.voice,
    looking: !!f.looking_to_play,
  }
}

/** The Chats tab: friends and conversations, then a conversation filling the screen. */
export function ChatsTab({ onConversation, chatWith = null }: { onConversation: (close: (() => void) | null) => void; chatWith?: { username: string; at: number } | null }) {
  const t = useT()
  const { token, me, push, fail } = useApp()
  const account = useMemo(() => (me ? accountOf(me) : null), [me])
  if (!token || !me?.id || !account) return null
  install(token, me.id, () => void fail(new Error(t('mobile.chat.signedOut'))))
  const site = (path: string) => void openExternal(`${API}${path}`)
  return (
    <FriendsPage
      account={account}
      onProfile={() => site(`/user/${encodeURIComponent(me.username)}`)}
      onWeb={site}
      onScanCode={() => scanLinkCode(t)}
      onJoinInvite={(invite) => push({ kind: 'game', slug: invite.slug })}
      onConversation={onConversation}
      chatWith={chatWith}
    />
  )
}

/**
 * Settings > Friends > Chat and calls: the same panel as the friends
 * list's gear (src/friends/ChatSettings.tsx), on a page of its own. It needs
 * the engine, so opening it starts chat on this phone as the Chats tab does.
 */
export function ChatSettingsScreen() {
  const t = useT()
  const { token, me, fail } = useApp()
  const account = useMemo(() => (me ? accountOf(me) : null), [me])
  if (!token || !me?.id || !account) return null
  install(token, me.id, () => void fail(new Error(t('mobile.chat.signedOut'))))
  return <ChatSettingsPanel available={!!account.chat} calls={!!account.voice} />
}

/**
 * What runs with the engine whichever tab is showing: new messages said in the
 * app, the count on the tab, and calls.
 */
export function ChatRuntime({ showing, onUnread }: { showing: boolean; onUnread: (n: number) => void }) {
  const t = useT()
  const { token, me, toast, fail } = useApp()
  if (token && me?.id) install(token, me.id, () => void fail(new Error(t('mobile.chat.signedOut'))))
  const friends = useFriends()
  const badge = useSocialBadge()
  const status = useChatStatus()
  const person = (id: string) => friends?.friends.find((x) => x.id === id) ?? friends?.messageRequests.accepted.find((x) => x.id === id) ?? friends?.messageRequests.incoming.find((x) => x.id === id) ?? null
  const nameOf = (id: string) => {
    const f = person(id)
    return f ? friendName(f) : t('chat.web.someone')
  }
  const avatarOf = (id: string) => person(id)?.avatarUrl ?? null
  const usernameOf = (id: string) => person(id)?.username ?? null
  const names = useRef(nameOf)
  names.current = nameOf
  const here = useRef(showing)
  here.current = showing

  useEffect(() => onUnread(badge.unread + badge.messageRequests), [badge.unread, badge.messageRequests, onUnread])
  useEffect(() => {
    if (status?.state === 'online') store.setChatHere()
  }, [status?.state])
  useEffect(() => {
    const stop = on<ChatMessage>('chat-message', (m) => {
      if (!m.outgoing && m.senderUser && !here.current) toast(t('mobile.chat.sentYouAMessage', { name: names.current(m.senderUser) }))
    })
    return () => void stop.then((f) => f())
  }, [toast, t])
  useEffect(() => startActiveBeacon(() => document.visibilityState === 'visible'), [])

  return me?.features?.voice ? <CallOverlay nameOf={nameOf} avatarOf={avatarOf} usernameOf={usernameOf} /> : null
}
