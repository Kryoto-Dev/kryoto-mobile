import { useEffect, useMemo, useState } from 'react'
import { Avatar, ProfileLink, TeamName } from '@/mobile/identity'
import { Bell, Check, Copy, Diamond, ExternalLink, Inbox, Library, MapPin, PenLine, Pin, Settings as SettingsIcon } from '@/ui/pixel-icons'
import { useT, useI18n } from '@/i18n'
import { dateLocale } from '@/mobile/format'
import { Button, Caption, Section, Stat, Tag } from '@/ui'
import { cn } from '@/lib/utils'
import { useDesign } from '@/lib/design'
import { formatPlaytime } from '@/lib/format'
import { STATUS_LABEL, STATUSES, isPlayStatus } from '@/hooks/useSaved'
import { API, openExternal, profile as loadProfile, siteUrl, type AccountProfile } from '@/mobile/auth'
import { savedLibrary, type SavedCounts, type SavedEntry } from '@/mobile/catalog'
import { useHideAdult, withoutAdult } from '@/mobile/adult'
import { useApp } from '@/mobile/context'
import { useConnectNew } from '@/mobile/connect'
import { Block, LinkRow, Note, Pic, Poster, Strip, TopInset } from '@/mobile/parts'
import { Badges } from '@/mobile/badges'
import { EmojiGlyph } from '@/rich/EmojiGlyph'
import { RichText } from '@/rich/RichText'
import { formatNumber } from '@/i18n/core'

/** A sideways strip of game covers, the list each one is in over its corner. */
function Covers({ entries, onOpen }: { entries: SavedEntry[]; onOpen: (slug: string) => void }) {
  const t = useT()
  return (
    <Strip>
      {entries.map((e) => (
        <button key={e.slug} type="button" onClick={() => onOpen(e.slug)} className="grid w-28 shrink-0 content-start gap-1.5 text-start">
          <div className="relative">
            <Poster src={e.coverVertical || e.cover || null} title={e.title || e.slug} nsfw={e.nsfw} />
            <span className="kryo-pill absolute left-1.5 top-1.5 bg-background px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-foreground">{t(STATUS_LABEL[e.status])}</span>
          </div>
          <span className="line-clamp-2 text-xs font-bold text-foreground">{e.title || e.slug}</span>
        </button>
      ))}
    </Strip>
  )
}

const updatedMs = (e: SavedEntry) => Date.parse(e.updatedAt ?? '') || 0

/** Profile: who you are, your lists and play time, then Notifications, Settings and Sign out. */
export function Profile() {
  const { token, me, signedIn, signIn, signOut, links, link, push, toast, fail, unread } = useApp()
  // How Kryoto connects is new to a player who had the app before it: Settings wears the dot until it is opened.
  const connectNew = useConnectNew()
  const { snapshot } = link
  const shelf = useDesign() === 'shelf'
  const { t, language } = useI18n()
  const [counts, setCounts] = useState<Partial<SavedCounts> | null>(null)
  const [entries, setEntries] = useState<SavedEntry[]>([])
  const [copied, setCopied] = useState(false)
  const [prof, setProf] = useState<AccountProfile | null>(null)

  // The profile as kryo.to's /user page shows it: its default banner, the
  // looks the account's perks allow, every picture as a full address.
  useEffect(() => {
    if (!token) {
      setProf(null)
      return
    }
    let current = true
    loadProfile(token)
      .then((p) => current && setProf(p))
      .catch(() => {})
    return () => {
      current = false
    }
  }, [token, me?.bannerUrl, me?.avatarUrl, me?.displayName])

  useEffect(() => {
    if (!token) return
    let current = true
    savedLibrary(token)
      .then((lib) => {
        if (!current) return
        setCounts(lib.counts)
        setEntries(lib.entries.filter((e) => !lib.hidden.includes(e.slug)))
      })
      .catch((e: unknown) => current && void fail(e))
    return () => {
      current = false
    }
  }, [token, fail])

  const stats = useMemo(() => {
    const games = (snapshot?.games ?? []).filter((g) => !g.hidden)
    const played = games.filter((g) => g.playtimeSeconds > 0)
    const total = games.reduce((sum, g) => sum + g.playtimeSeconds, 0)
    const top = [...played].sort((a, b) => b.playtimeSeconds - a.playtimeSeconds).slice(0, 5)
    return { total, played: played.length, top, longest: top[0]?.playtimeSeconds ?? 0 }
  }, [snapshot])

  const hideAdult = useHideAdult()
  const recent = useMemo(() => withoutAdult([...entries], hideAdult).sort((a, b) => updatedMs(b) - updatedMs(a)).filter((e) => isPlayStatus(e.status)).slice(0, 8), [entries, hideAdult])

  const pcName = links.lan?.name || links.relay?.name || ''

  // Who this is: the signed-in account, else whoever is signed in on the linked PC.
  const pc = snapshot?.profile ?? null
  const ident =
    signedIn
      ? { name: me ? me.displayName || me.username : t('chat.setup.loading'), username: me?.username, avatar: siteUrl(me?.avatarUrl), supporter: me?.isSupporter, kryos: me?.kryos?.balance ?? null, fromPc: false }
      : pc
        ? { name: pc.displayName || pc.username, username: pc.username, avatar: siteUrl(pc.avatarUrl), supporter: pc.supporter, kryos: pc.kryos, fromPc: true }
        : null
  const listCounts: Partial<Record<string, number>> | null = signedIn ? (counts ?? {}) : (pc?.counts ?? null)

  const open = (url: string) => void openExternal(url)

  // The full account page needs the loaded account; until then (or from a PC) the short header.
  const account = signedIn ? me : null
  const joined = account?.createdAt ? new Date(account.createdAt) : null
  const joinedText = joined && !Number.isNaN(joined.getTime()) ? joined.toLocaleDateString(dateLocale(language), { month: 'long', year: 'numeric' }) : null
  const kryoId = account?.id ? `K// ${account.id.replace(/\B(?=(\d{4})+(?!\d))/g, ' ')}` : null
  // What the page draws: the site's answer once it is in, the account's own fields until then.
  const view = account
    ? {
        name: prof?.displayName || account.displayName || account.username,
        banner: prof ? prof.bannerUrl : siteUrl(account.bannerUrl),
        avatar: prof ? prof.avatarUrl : siteUrl(account.avatarUrl),
        accent: prof ? prof.accentColor : null,
        status: prof ? prof.customStatus : account.profileCustomStatus,
        statusIcon: prof?.customStatusIcon ?? null,
        bio: prof?.bio ?? account.bio,
        // Drawn exactly as the site draws them, once the site has answered.
        badges: prof?.badges ?? [],
        location: prof?.location ?? null,
        links: prof?.links ?? [],
        kryos: prof ? prof.kryos : (account.kryos?.balance ?? null),
      }
    : null

  const copyName = (text: string) => {
    navigator.clipboard.writeText(text).then(() => toast(t('mobile.profile.copiedText', { text }))).catch(() => {})
  }

  const copyId = () => {
    if (!account?.id) return
    navigator.clipboard
      .writeText(account.id)
      .then(() => {
        setCopied(true)
        window.setTimeout(() => setCopied(false), 1800)
        toast(t('mobile.profile.kIdCopied'))
      })
      .catch(() => toast(t('mobile.profile.couldNotCopyTheK')))
  }

  const cells: [string, number][] = listCounts
    ? [
        [t('mobile.profile.total'), STATUSES.reduce((n, s) => (isPlayStatus(s) ? n + (listCounts[s] ?? 0) : n), 0)],
        [t('library.status.playing'), listCounts.playing ?? 0],
        [t('library.status.completed'), listCounts.completed ?? 0],
        [t('mobile.profile.plan'), listCounts.plan ?? 0],
        [t('mobile.profile.onHold'), listCounts.onhold ?? 0],
        [t('mobile.profile.favorites'), listCounts.favorite ?? 0],
      ]
    : []

  return (
    <div className="flex min-h-full flex-col">
      <TopInset />
      {account && view ? (
        <div className="relative">
          {/* kryo.to's banner shape (3:1, what its crop editor saves), so nothing the editor promised is cut off. */}
          <div className="relative aspect-[3/1] w-full overflow-hidden border-b border-border bg-card">
            {view.banner && shelf ? (
              // The new design: the banner's box while it loads, the plain wash with Try again if it fails.
              <Pic key={view.banner} src={view.banner} retry className="size-full bg-linear-to-br from-secondary via-muted/40 to-background" imgClassName="size-full object-cover object-center" fallback={<span className="sr-only">{t('mobile.profile.theBannerDidNotLoad')}</span>} />
            ) : view.banner ? (
              <img key={view.banner} src={view.banner} alt="" draggable={false} decoding="async" onError={(e) => { e.currentTarget.style.display = 'none' }} className="size-full object-cover object-center" />
            ) : (
              <div className="size-full bg-linear-to-br from-secondary via-muted/40 to-background" />
            )}
            <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-1/3 bg-linear-to-t from-background/90 via-background/30 to-transparent" />
          </div>
          {view.accent ? (
            <div
              aria-hidden
              className="pointer-events-none absolute inset-x-0 -bottom-24 h-40 opacity-25 blur-3xl"
              style={{ background: `radial-gradient(ellipse at center, ${view.accent} 0%, transparent 70%)` }}
            />
          ) : null}
          <div
            className="absolute -bottom-10 start-4 z-10 size-20 overflow-hidden rounded-full border-4 border-background bg-card"
            style={view.accent ? { boxShadow: `0 0 0 2px ${view.accent}, 0 8px 24px -4px ${view.accent}40` } : undefined}
          >
            <ProfileLink username={account?.username} className="block size-full">
              <Avatar src={view.avatar} name={view.name} className="size-full border-0 text-2xl" />
            </ProfileLink>
          </div>
        </div>
      ) : null}
      <div className={cn('grid gap-6 px-4 pb-8', account ? 'pt-14' : 'pt-5')}>
        {account && view ? (
          <div className="grid gap-2">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <h1 className="min-w-0 break-words text-2xl font-bold leading-tight text-foreground"><button type="button" className="text-start" onClick={() => copyName(view.name)}><TeamName username={account.username}>{view.name}</TeamName></button></h1>
              <div className="flex flex-wrap items-center gap-1.5">
                <Badges badges={view.badges} onOpen={(href) => open(`${API}${href}`)} />
              </div>
            </div>
            <Caption>
              <button type="button" onClick={() => copyName(account.username)}><TeamName username={account.username}><bdi>@{account.username}</bdi></TeamName></button>
              {joinedText ? ` · ${t('mobile.profile.joinedJoinedtext', { joinedText })}` : ''}
            </Caption>
            {view.status ? (
              <Note className="italic">
                {view.statusIcon ? <EmojiGlyph emoji={view.statusIcon} size={16} className="me-1 align-[-3px]" /> : null}
                <RichText text={view.status} />
              </Note>
            ) : null}
            {view.location ? (
              <Note className="flex items-center gap-1.5">
                <MapPin className="size-3.5 shrink-0" aria-hidden />
                {view.location}
              </Note>
            ) : null}
            {view.bio ? <p className="whitespace-pre-line break-words text-sm leading-relaxed text-foreground/90"><RichText text={view.bio} /></p> : null}
            {view.links.length ? (
              <div className="flex flex-wrap gap-1.5">
                {view.links.map((l) => (
                  <button
                    key={l.url}
                    type="button"
                    onClick={() => open(l.url)}
                    className="kryo-pill inline-flex items-center gap-1 border border-border px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground"
                  >
                    {l.label || l.platform}
                    <ExternalLink className="size-3" aria-hidden />
                  </button>
                ))}
              </div>
            ) : null}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {kryoId ? (
                <span className="kryo-pill inline-flex items-center gap-1.5 border border-border bg-card py-0.5 ps-3 pe-1 text-[11px] font-bold tracking-wider text-foreground">
                  {kryoId}
                  <button type="button" aria-label={t('mobile.profile.copyKId')} onClick={copyId} className="kryo-pill grid size-6 place-items-center text-muted-foreground">
                    {copied ? <Check className="size-3.5 text-success" /> : <Copy className="size-3.5" />}
                  </button>
                </span>
              ) : null}
              {view.kryos != null ? <Caption>{t('mobile.profile.kryosCount', { kryos: view.kryos })}</Caption> : null}
            </div>
          </div>
        ) : ident ? (
          <div className="flex items-center gap-4">
            <ProfileLink username={ident.username} className="shrink-0">
              <Avatar src={ident.avatar} name={ident.name} className="size-16 text-xl" />
            </ProfileLink>
            <div className="grid min-w-0 gap-0.5">
              <ProfileLink username={ident.username} className="truncate text-base font-bold text-foreground"><TeamName username={ident.username}>{ident.name}</TeamName></ProfileLink>
              {ident.username ? <Caption><ProfileLink username={ident.username}><TeamName username={ident.username}><bdi>@{ident.username}</bdi></TeamName></ProfileLink></Caption> : null}
              <div className="flex flex-wrap items-center gap-2 pt-1">
                {ident.supporter ? <Tag tone="primary">{t('mobile.profile.supporter')}</Tag> : null}
                {ident.kryos != null ? <Caption>{t('mobile.profile.kryosCount', { kryos: ident.kryos })}</Caption> : null}
              </div>
              {ident.fromPc ? <Caption>{pcName ? t('mobile.profile.fromName', { name: pcName }) : t('mobile.profile.fromYourPc')}</Caption> : null}
            </div>
          </div>
        ) : null}

        {!signedIn ? (
          <Block>
            <p className="text-sm font-bold text-foreground">{ident ? t('mobile.profile.signInOnThisPhone') : t('mobile.profile.signInToSeeYour')}</p>
            <Note>{ident ? t(pcName ? 'mobile.profile.seeingNamesAccount' : 'mobile.profile.seeingYourPcsAccount', { name: pcName }) : t('mobile.profile.yourAccountKeepsYourLists')}</Note>
            <Button variant="primary" onClick={signIn}>
              {t('chat.web.signIn')}
            </Button>
          </Block>
        ) : null}

        {signedIn ? (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => push({ kind: 'editProfile' })}>
              <PenLine className="size-3.5" aria-hidden />
              {t('mobile.settings.editProfile')}
            </Button>
            <Button size="sm" onClick={() => push({ kind: 'collections' })}>
              <Library className="size-3.5" aria-hidden />
              {t('shell.menu.collections')}
            </Button>
            {/* Claims and the donor board are here; the page opens kryo.to's /perks for the rest. */}
            <Button size="sm" onClick={() => push({ kind: 'settings', section: 'donations' })}>
              <Diamond className="size-3.5" aria-hidden />
              {t('shell.menu.perks')}
            </Button>
          </div>
        ) : null}

        <div className="grid gap-2">
          {signedIn ? <LinkRow icon={<Bell />} label={t('shell.menu.notifications')} badge={unread} onClick={() => push({ kind: 'notifications' })} /> : null}
          {signedIn ? <LinkRow icon={<Inbox />} label={t('mobile.notify.group.requests')} hint={t('mobile.profile.askForAGameAnd')} onClick={() => push({ kind: 'requests' })} /> : null}
          <LinkRow icon={<Pin />} label={t('shell.sites.title')} hint={t('shell.sites.intro')} onClick={() => push({ kind: 'sites' })} />
          <LinkRow icon={<SettingsIcon />} label={t('shell.menu.settings')} hint={t('mobile.profile.thisPhoneYourPcAnd')} isNew={connectNew} onClick={() => push({ kind: 'settings' })} />
        </div>

        {cells.some(([, value]) => value > 0) ? (
          <div className="kryo-radius grid grid-cols-3 gap-px overflow-hidden border border-border bg-border">
            {cells.map(([label, value]) => (
              <div key={label} className="grid justify-items-center gap-0.5 bg-card px-2 py-3">
                <span className="text-base font-bold text-foreground">{formatNumber(language, value)}</span>
                <Caption>{label}</Caption>
              </div>
            ))}
          </div>
        ) : null}

        {recent.length ? (
          <Section title={t('mobile.profile.recentlyUpdated')}>
            <Covers entries={recent} onOpen={(slug) => push({ kind: 'game', slug })} />
            <LinkRow label={t('mobile.profile.manageMyListsOnKryo')} external onClick={() => open(`${API}/library`)} />
          </Section>
        ) : null}

        {snapshot ? (
          <Section title={t('game.page.playTime')}>
              <dl className="grid grid-cols-2 gap-2">
                <Stat label={t('mobile.profile.playedInAll')} value={formatPlaytime(t, stats.total)} />
                <Stat label={t('shell.search.games')} value={String(stats.played)} />
              </dl>
              {stats.top.length ? (
                <Block>
                  {stats.top.map((g) => (
                    <div key={g.id} className="grid gap-1.5">
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="truncate text-xs text-foreground">{g.title}</span>
                        <span className="shrink-0 text-xs font-bold text-foreground">{formatPlaytime(t, g.playtimeSeconds)}</span>
                      </div>
                      <div className="m-meter kryo-pill h-1 overflow-hidden bg-secondary">
                        <div className="m-meter__fill kryo-pill h-full bg-primary" style={{ width: `${Math.max((g.playtimeSeconds / stats.longest) * 100, 2)}%` }} />
                      </div>
                    </div>
                  ))}
                </Block>
              ) : null}
          </Section>
        ) : null}

        {signedIn ? (
          <Button size="sm" variant="danger" onClick={signOut}>
            {t('chat.web.signOut')}
          </Button>
        ) : null}

        <p className="text-center text-[10px] uppercase tracking-[0.3em] text-muted-foreground">Kryoto Mobile {__APP_VERSION__}</p>
      </div>
    </div>
  )
}
