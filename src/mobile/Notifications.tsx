import { useEffect, useState } from 'react'
import { Check as CheckIcon, Download, ExternalLink, Settings } from '@/ui/pixel-icons'
import { Button, IconButton } from '@/ui'
import { isTauri } from '@/lib/bridge'
import { IS_PREVIEW_BUILD } from '@/lib/endpoint'
import { API, openExternal } from '@/mobile/auth'
import { useApp } from '@/mobile/context'
import { Busy, Note, Notice, PageHeader } from '@/mobile/parts'
import { request } from '@/mobile/net'
import { mobileAction } from '@/mobile/platform'
import { store } from '@/mobile/storage'
import { useT } from '@/i18n'

type Item = { id: string; title: string; body: string; url: string | null; readAt: string | null }
type Update = { available: boolean; version: string }

export function UpdatePrompt() {
  const t = useT()
  const [update, setUpdate] = useState<Update | null>(null)
  const [busy, setBusy] = useState(false)
  const { toast, fail } = useApp()
  useEffect(() => {
    // Kryoto Mobile Preview asks for newer Preview builds (MobileUpdater.kt reads the `preview` pre-release), and soon.
    if (!isTauri()) return
    let checked = 0
    let current = true
    const check = () => {
      if (document.visibilityState !== 'visible' || Date.now() - checked < (IS_PREVIEW_BUILD ? 15 * 60 * 1000 : 6 * 60 * 60 * 1000)) return
      checked = Date.now()
      void mobileAction<Update>('checkUpdate').then((u) => {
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
    <p className="text-xs font-bold">{t('mobile.notifications.update.ready', { version: update.version })}</p>
    <Note>{t('mobile.notifications.update.note')}</Note>
    <div className="flex gap-2">
      <Button variant="primary" disabled={busy} onClick={() => {
        setBusy(true)
        void mobileAction('installUpdate').catch((e: unknown) => toast(fail(e))).finally(() => setBusy(false))
      }}><Download className="size-3" />{busy ? t('mobile.notifications.update.preparing') : t('mobile.notifications.update.install')}</Button>
      <Button disabled={busy} onClick={() => { store.setUpdateLater(update.version); setUpdate(null) }}>{t('mobile.notifications.update.later')}</Button>
    </div>
  </aside>
}

/** A notification's own page in the app when it has one here: a game's page. */
function inAppPage(url: string | null): string | null {
  const m = url ? /^\/game\/([a-z0-9-]{1,120})(?:[?#].*)?$/.exec(url) : null
  return m ? m[1]! : null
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
    <PageHeader title={t('mobile.notifications.title')} onBack={back} right={<IconButton label={t('mobile.notifications.settingsLabel')} onClick={() => push({ kind: 'settings', section: 'phone' })}><Settings className="size-3.5" /></IconButton>} />
    <div className="grid gap-3 p-4">
      {error ? <Notice title={t('mobile.notifications.errorTitle')} body={error} retry={() => setAttempt((n) => n + 1)} /> : null}
      {!items && !error ? <Busy /> : null}
      {items && !items.length && !error ? <Notice title={t('mobile.notifications.emptyTitle')} body={t('mobile.notifications.emptyBody')} /> : null}
      {items?.length ? <section className="grid gap-2">
        {items.some((n) => !n.readAt) ? <div className="flex items-center justify-end">
          <Button onClick={() => markRead('all')}><CheckIcon className="size-3" />{t('mobile.notifications.markAllRead')}</Button>
        </div> : null}
        {items.map((n) => {
          const slug = inAppPage(n.url)
          const url = n.url && /^\/(?!\/)/.test(n.url) ? `${API}${n.url}` : null
          const openIt = () => {
            if (!n.readAt) markRead([n.id])
            if (slug) push({ kind: 'game', slug })
            else if (url) void openExternal(url)
          }
          return <article key={n.id} className={`kryo-radius grid gap-1 border bg-card p-3 [overflow-wrap:anywhere] ${n.readAt ? 'border-border' : 'border-primary'}`}>
            {slug || url ? <a href={url ?? undefined} onClick={(e) => { e.preventDefault(); openIt() }} className="inline-flex items-center gap-1 text-xs font-bold underline underline-offset-2 focus-visible:outline focus-visible:outline-2">
              {n.title}
              {slug ? null : <ExternalLink className="size-3 shrink-0 no-underline" aria-label={t('mobile.store.opensSite')} />}
            </a> : <p className="text-xs font-bold">{n.title}</p>}
            <Note>{n.body}</Note>
          </article>
        })}
      </section> : null}
    </div>
  </div>
}
