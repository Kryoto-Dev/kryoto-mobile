import { useEffect, useState } from 'react'
import { Check as CheckIcon, Download, ExternalLink, Settings } from '@/ui/pixel-icons'
import { Button, Caption, IconButton } from '@/ui'
import { isTauri } from '@/lib/bridge'
import { IS_PREVIEW_BUILD } from '@/lib/endpoint'
import { API, openExternal } from '@/mobile/auth'
import { useApp } from '@/mobile/context'
import { Busy, Note, Notice, PageHeader } from '@/mobile/parts'
import { request } from '@/mobile/net'
import { checkAppUpdate, installAppUpdate, type AppUpdate } from '@/mobile/platform'
import { store } from '@/mobile/storage'
import { useT } from '@/i18n'

type Item = { id: string; title: string; body: string; url: string | null; readAt: string | null }

export function UpdatePrompt() {
  const t = useT()
  const [update, setUpdate] = useState<AppUpdate | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { fail } = useApp()
  useEffect(() => {
    // Kryoto Mobile Preview asks for newer Preview builds (MobileUpdater.kt reads the `preview` pre-release), and soon.
    // When GitHub does not answer, the Kryoto Nodes may stand in (platform.ts checkAppUpdate).
    if (!isTauri()) return
    let checked = 0
    let current = true
    const check = () => {
      if (document.visibilityState !== 'visible' || Date.now() - checked < (IS_PREVIEW_BUILD ? 15 * 60 * 1000 : 6 * 60 * 60 * 1000)) return
      checked = Date.now()
      void checkAppUpdate().then((u) => {
        // Later holds a day, and only for that build: a newer Preview build asks at once.
        if (current && u.available && Date.now() - store.updateLater(u.version) > 24 * 60 * 60 * 1000) setUpdate(u)
      }).catch(() => {})
    }
    check()
    document.addEventListener('visibilitychange', check)
    return () => { current = false; document.removeEventListener('visibilitychange', check) }
  }, [])
  if (!update) return null
  return <aside role="status" className="kryo-radius fixed inset-x-4 bottom-[calc(var(--sab)+6rem)] z-50 grid gap-2 border border-primary bg-card p-4 shadow-xl">
    <p className="text-xs font-bold">{t('mobile.inbox.kryotoMobileVersionIsReady', { version: update.version })}</p>
    <Note>{t('mobile.inbox.downloadAndInstallItHere')}</Note>
    {update.from === 'nodes' ? <Caption>{t('mobile.settings.fromNodes')}</Caption> : null}
    {/* Here and not in a toast, which would lie over the button to try again. */}
    {error ? <p role="alert" className="text-xs text-destructive">{error}</p> : null}
    <div className="flex gap-2">
      <Button variant="primary" disabled={busy} onClick={() => {
        setBusy(true)
        setError(null)
        void installAppUpdate(update).catch((e: unknown) => setError(fail(e))).finally(() => setBusy(false))
      }}><Download className="size-3" />{busy ? t('mobile.inbox.preparingUpdate') : t('mobile.inbox.installUpdate')}</Button>
      <Button disabled={busy} onClick={() => { store.setUpdateLater(update.version); setUpdate(null) }}>{t('boot.runtimes.later')}</Button>
    </div>
  </aside>
}

/** A notification's own page in the app when it has one here: a game's page. */
function inAppPage(url: string | null): string | null {
  const m = url ? /^\/game\/([a-z0-9-]{1,120})(?:[?#].*)?$/.exec(url) : null
  return m ? m[1]! : null
}

/**
 * A notification about one of the account's requests (`/requests#r-<slug>`,
 * `/requests?r=<slug>`, an old `/requests/<slug>`): Your requests, here.
 */
function requestPage(url: string | null): { pick?: string } | null {
  if (!url || !/^\/requests(?:[/?#]|$)/.test(url)) return null
  const pick = (/^\/requests\/([a-z0-9][a-z0-9-]*)(?:[?#]|$)/i.exec(url) ?? /[?&]r=([a-z0-9][a-z0-9-]*)/i.exec(url) ?? /#r-([a-z0-9][a-z0-9-]*)$/i.exec(url))?.[1]
  return pick && pick !== 'new' ? { pick } : {}
}

/** What is new on the account. The phone's own alerts and kryo.to's channels are in Settings. */
export function NotificationsPage() {
  const t = useT()
  const { back, push, token, toast, fail, setUnread } = useApp()
  const [items, setItems] = useState<Item[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (!token) { setItems([]); return }
    let current = true
    setError(null)
    void request<{ notifications: Item[]; unreadCount?: number }>(`${API}/api/notifications?limit=30`, { token })
      .then(({ json }) => {
        if (!current) return
        setItems(json.notifications)
        if (typeof json.unreadCount === 'number') setUnread(json.unreadCount)
      })
      .catch((e: unknown) => { if (current) setError(fail(e)) })
    return () => { current = false }
  }, [token, fail, attempt, setUnread])
  const markRead = (ids: string[] | 'all') => {
    if (!items) return
    const was = items
    const now = new Date().toISOString()
    const next = items.map((n) => (n.readAt || (ids !== 'all' && !ids.includes(n.id)) ? n : { ...n, readAt: now }))
    setItems(next)
    setUnread(next.filter((n) => !n.readAt).length)
    void request<{ unreadCount?: number }>(`${API}/api/notifications`, { method: 'POST', token, body: ids === 'all' ? { all: true } : { ids } })
      .then(({ json }) => { if (typeof json.unreadCount === 'number') setUnread(json.unreadCount) })
      .catch((e: unknown) => {
        setItems(was)
        setUnread(was.filter((n) => !n.readAt).length)
        toast(fail(e))
      })
  }
  return <div className="flex min-h-full flex-col">
    <PageHeader title={t('shell.menu.notifications')} onBack={back} right={<IconButton label={t('mobile.inbox.notificationSettings')} onClick={() => push({ kind: 'settings', section: 'phone' })}><Settings className="size-3.5" /></IconButton>} />
    <div className="grid gap-3 p-4">
      {error ? <Notice title={t('mobile.inbox.couldNotLoadYourNotifications')} body={error} retry={() => setAttempt((n) => n + 1)} /> : null}
      {!items && !error ? <Busy /> : null}
      {items && !items.length && !error ? <Notice title={t('mobile.inbox.nothingNew')} body={t('mobile.inbox.repliesFriendsYourRequestsAnd')} /> : null}
      {items?.length ? <section className="grid gap-2">
        {items.some((n) => !n.readAt) ? <div className="flex items-center justify-end">
          <Button onClick={() => markRead('all')}><CheckIcon className="size-3" />{t('shell.markAllRead')}</Button>
        </div> : null}
        {items.map((n) => {
          const slug = inAppPage(n.url)
          const url = n.url && /^\/(?!\/)/.test(n.url) ? `${API}${n.url}` : null
          const requests = slug ? null : requestPage(n.url)
          const openIt = () => {
            if (!n.readAt) markRead([n.id])
            if (slug) push({ kind: 'game', slug })
            else if (requests) push({ kind: 'requests', ...requests })
            else if (url) void openExternal(url)
          }
          return <article key={n.id} className={`kryo-radius grid gap-1 border bg-card p-3 [overflow-wrap:anywhere] ${n.readAt ? 'border-border' : 'border-primary'}`}>
            {slug || url ? <a href={url ?? undefined} onClick={(e) => { e.preventDefault(); openIt() }} className="inline-flex items-center gap-1 text-xs font-bold underline underline-offset-2 focus-visible:outline focus-visible:outline-2">
              {n.title}
              {slug || requests ? null : <ExternalLink className="size-3 shrink-0 no-underline" aria-label={t('mobile.game.opensKryoTo')} />}
            </a> : <p className="text-xs font-bold">{n.title}</p>}
            <Note>{n.body}</Note>
          </article>
        })}
      </section> : null}
    </div>
  </div>
}
