import { useEffect, useState, type FormEvent } from 'react'
import { ExternalLink, MessagesSquare, Pin, PinOff } from '@/ui/pixel-icons'
import { Button, Caption, IconButton, Label, inputCls } from '@/ui'
import { useT } from '@/i18n'
import { acct } from '@/mobile/account/api'
import { API, openExternal } from '@/mobile/auth'
import { useApp } from '@/mobile/context'
import { Block, Note, PageHeader } from '@/mobile/parts'
import { FLUXER_APP, MAX_PINNED, SUGGESTED, openSite, pinSite, setChatProvider, siteAddress, siteName, unpinSite, useSitesState } from '@/mobile/sites'

/**
 * Pinned sites on the phone, and Fluxer as the chat: the Friends tab when
 * Fluxer is the chat provider, and a page from Profile otherwise. Each site
 * opens over Kryoto in the browser's Custom Tab (sites.ts).
 */
export function SitesScreen({ fluxerChat = false }: { fluxerChat?: boolean }) {
  const t = useT()
  const { token, signedIn, back } = useApp()
  const { pinned, chatProvider } = useSitesState()
  const [typed, setTyped] = useState('')
  const [bad, setBad] = useState(false)
  const [linked, setLinked] = useState<string | null | undefined>(undefined)
  useEffect(() => {
    if (!fluxerChat || !token) return
    let alive = true
    void acct<{ fluxer?: { username?: string | null; name?: string } | null }>(token, '/api/account/connections')
      .then((r) => alive && setLinked(r.fluxer ? r.fluxer.username || r.fluxer.name || '' : null))
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [fluxerChat, token])
  const add = (e: FormEvent) => {
    e.preventDefault()
    const url = siteAddress(typed)
    if (!url) return setBad(true)
    void pinSite(token, url, '').catch(() => {})
    setTyped('')
  }
  const have = new Set(pinned.map((s) => s.url.replace(/\/$/, '')))
  return (
    <div>
      {fluxerChat ? null : <PageHeader title={t('shell.sites.title')} onBack={back} />}
      <div className="grid gap-4 p-4">
      {fluxerChat ? (
        <Block>
          <div className="flex items-center gap-2">
            <MessagesSquare className="size-4" aria-hidden />
            <Label>{t('shell.sites.chatFluxer')}</Label>
          </div>
          <Note>{t('shell.sites.chatFluxerHintPhone')}</Note>
          {linked ? <Note>{t('shell.sites.fluxerSignInAs', { name: linked })}</Note> : null}
          {signedIn && linked === null ? (
            <>
              <Note>{t('shell.sites.fluxerNotLinked')}</Note>
              <Button size="sm" className="w-fit" onClick={() => void openExternal(`${API}/settings#connections`)}>
                {t('shell.sites.fluxerLink')}
              </Button>
            </>
          ) : null}
          <Button variant="primary" onClick={() => openSite(FLUXER_APP)}>
            <ExternalLink className="size-3.5" aria-hidden />
            {t('shell.sites.chatFluxer')}
          </Button>
        </Block>
      ) : null}

      <Block title={t('shell.sites.chatProvider')}>
        <div className="grid grid-cols-2 gap-2">
          <Button size="sm" variant={chatProvider === 'kryoto' ? 'primary' : 'outline'} aria-pressed={chatProvider === 'kryoto'} onClick={() => void setChatProvider(token, 'kryoto').catch(() => {})}>
            {t('shell.sites.chatKryoto')}
          </Button>
          <Button size="sm" variant={chatProvider === 'fluxer' ? 'primary' : 'outline'} aria-pressed={chatProvider === 'fluxer'} onClick={() => void setChatProvider(token, 'fluxer').catch(() => {})}>
            {t('shell.sites.chatFluxer')}
          </Button>
        </div>
        {/* On the Fluxer screen the hint is already in the block above. */}
        {fluxerChat ? null : <Note>{chatProvider === 'fluxer' ? t('shell.sites.chatFluxerHintPhone') : t('shell.sites.chatKryotoHint')}</Note>}
      </Block>

      <Block title={t('shell.sites.title')}>
        <Note>{t('shell.sites.intro')}</Note>
        {pinned.length ? (
          <ul className="grid gap-1.5">
            {pinned.map((s) => (
              <li key={s.id} className="kryo-radius flex items-center gap-2 border border-border px-3 py-2">
                <button type="button" className="grid min-w-0 grow text-start" onClick={() => openSite(s.url)}>
                  <span className="truncate text-sm font-bold text-foreground">{s.title}</span>
                  <span className="truncate text-[11px] text-muted-foreground">{siteName(s.url)}</span>
                </button>
                <IconButton label={t('shell.sites.unpin', { site: s.title })} onClick={() => void unpinSite(token, s.id).catch(() => {})}>
                  <PinOff className="size-3.5" aria-hidden />
                </IconButton>
              </li>
            ))}
          </ul>
        ) : (
          <Note>{t('shell.sites.emptyBodyPhone')}</Note>
        )}
        <form onSubmit={add} className="grid gap-2">
          <Caption>{t('shell.sites.add')}</Caption>
          <div className="flex gap-2">
            <input
              className={inputCls}
              inputMode="url"
              autoCapitalize="off"
              spellCheck={false}
              placeholder={t('shell.sites.addressPlaceholder')}
              aria-label={t('shell.sites.address')}
              value={typed}
              onChange={(e) => {
                setTyped(e.target.value)
                setBad(false)
              }}
            />
            <Button type="submit" variant="primary" disabled={!typed.trim() || pinned.length >= MAX_PINNED}>
              <Pin className="size-3.5" aria-hidden />
              {t('shell.sites.pin')}
            </Button>
          </div>
          {bad ? <Note className="text-destructive">{t('shell.sites.badAddress')}</Note> : null}
        </form>
        {SUGGESTED.some((s) => !have.has(s.url.replace(/\/$/, ''))) ? (
          <div className="grid gap-2">
            <Caption>{t('shell.sites.suggested')}</Caption>
            <div className="flex flex-wrap gap-2">
              {SUGGESTED.filter((s) => !have.has(s.url.replace(/\/$/, ''))).map((s) => (
                <Button key={s.url} size="sm" onClick={() => { void pinSite(token, s.url, s.title).catch(() => {}); openSite(s.url) }}>
                  {s.title}
                </Button>
              ))}
            </div>
          </div>
        ) : null}
      </Block>
      </div>
    </div>
  )
}
