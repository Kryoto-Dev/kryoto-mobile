import { createContext, useContext } from 'react'
import type { Me, RemoteConsent } from '@/mobile/auth'
import type { LibraryLink } from '@/mobile/link'
import type { Links } from '@/mobile/storage'
import type { MobileSetting } from '@/mobile/settings-links'

export type ToastOptions = {
  /** Takes back what the toast confirms: an Undo button on it. */
  undo?: () => unknown
  /** The setting it names: tapping the message opens it there. */
  setting?: MobileSetting
}

/**
 * The pages inside Settings (src/mobile/Settings.tsx): this phone's
 * notifications, chat and calls, and the kryo.to account's own pages
 * (src/mobile/account/settings).
 */
export type SettingsSection = 'phone' | 'connect' | 'chat' | 'account' | 'appearance' | 'notifications' | 'security' | 'donations'

/** Where a push goes: a catalog game, a game on the PC, the pairing screen, approving another device's sign-in, Settings, or an account screen. */
export type Page =
  | { kind: 'game'; slug: string }
  | { kind: 'lib'; id: string }
  /** `send`: a game to send to the PC once it is connected (Download with no PC linked). */
  | { kind: 'connect'; send?: string }
  | { kind: 'notifications' }
  | { kind: 'approve'; code: string }
  | { kind: 'collections' }
  | { kind: 'collection'; id: string }
  | { kind: 'settings'; section?: SettingsSection }
  | { kind: 'editProfile' }
  /** Request a game and Your requests. `q`: what a search did not find; `update`: the listing to ask an update for; `pick`: a request to point out. */
  | { kind: 'requests'; q?: string; update?: string; pick?: string }
  /** Pinned sites and the chat provider (SitesScreen.tsx). */
  | { kind: 'sites' }

export interface AppContext {
  token: string | null
  /** The signed-in account, once loaded. */
  me: Me | null
  /** Fetch the signed-in account again (after a save changed it). */
  reloadMe(): Promise<void>
  /** Signed in or not, loaded or not. */
  signedIn: boolean
  links: Links
  setLinks(next: Links): void
  link: LibraryLink
  push(page: Page): void
  back(): void
  toast(message: string, options?: ToastOptions): void
  /** Show the sign-in screen; it returns to where the player was. */
  signIn(): void
  signOut(): void
  /** An error's text for the player; a 401 from kryo.to also signs out. */
  fail(error: unknown): string
  /** Remote for the signed-in account; null while unknown or signed out (off). */
  remote: RemoteConsent | null
  /** Turn Remote on or off for the account, on an explicit tap. */
  setRemote(enabled: boolean): Promise<void>
  /** kryo.to said Remote is off: follow it here, without saving anything. */
  remoteWasOff(): void
  /** Unread kryo.to notifications, for the badges; 0 signed out. */
  unread: number
  /** The notifications page read or marked some: the badges follow at once. */
  setUnread(count: number): void
  /**
   * Download pressed with no PC linked: Connect opens, and once a PC is
   * connected the player is back on the game's page and the download is sent.
   */
  connectThenSend(slug: string): void
}

/** Opens the Chats tab on a conversation with this account (Message on a game's Players). */
export const MOBILE_CHAT_WITH = 'mobile-chat-with'

export const App = createContext<AppContext | null>(null)

export function useApp(): AppContext {
  const ctx = useContext(App)
  if (!ctx) throw new Error('useApp outside the app')
  return ctx
}
