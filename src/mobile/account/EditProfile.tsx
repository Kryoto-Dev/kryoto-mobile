import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Camera, Check as CheckIcon, ImageOff, Lock, Plus, Trash2, X } from '@/ui/pixel-icons'
import { Button, Caption, Dropdown } from '@/ui'
import { cn } from '@/lib/utils'
import { API, siteUrl, type Me } from '@/mobile/auth'
import { useApp } from '@/mobile/context'
import { Busy, Notice, PageHeader, Pic } from '@/mobile/parts'
import { acct } from './api'
import { Cropper } from './Cropper'
import { FieldRow, LinkOut, Panel, RichField, SaveBar, TextField, ToggleRow } from './forms'
import { classifyImage, pickImage, stillFrame, uploadImage } from './media'
import { useT, useI18n } from '@/i18n'
import {
  ANIMATED_BANNER_STILL,
  ANIMATED_STILL_NOTICE,
  ART_CREDIT,
  AVATAR_FRAMES,
  BIO_LIMIT_DEFAULT,
  BIO_LIMIT_PATRON,
  DEFAULT_STATUS_ICON,
  DISPLAY_NAME_LIMIT,
  EMPTY_LOCATION,
  LINK_LABEL_LIMIT,
  LOCATION_TEXT_LIMIT,
  MAX_CUSTOM_STATUS_LENGTH,
  MAX_PROFILE_LINKS,
  PLATFORM_INFO,
  PLATFORM_OPTIONS,
  PROFILE_ACCENT_PRESETS,
  STOCK_BANNERS,
  countryOptions,
  defaultBannerFor,
  frameIdOf,
  isProfilePlatform,
  isSingleEmoji,
  normalizeStatusEmoji,
  profileEntitlements,
  type AvatarFrameId,
  type LocationDraft,
  type ProfileLinkDraft,
} from './profile-options'

/** Everything the form edits; compared against the last saved copy to know what changed. */
type Draft = {
  displayName: string
  bio: string
  location: LocationDraft
  avatarUrl: string
  bannerUrl: string
  accent: string
  links: ProfileLinkDraft[]
  status: string
  statusIcon: string
  frame: AvatarFrameId
  isProfilePublic: boolean
  isLibraryPublic: boolean
  isAnonymous: boolean
}

type Staged = { blob: Blob; animated: boolean }
type Pending = { avatar: Staged | null; banner: Staged | null }
type Recent = { avatars: string[]; banners: string[] }
type Say = { msg: string; ok: boolean } | null

/** The account as the form starts, the same fallbacks the web form uses. */
function draftFrom(u: Me): Draft {
  return {
    displayName: u.displayName ?? '',
    bio: u.bio ?? '',
    location: { country: u.profileLocation?.country ?? '', state: u.profileLocation?.state ?? '', city: u.profileLocation?.city ?? '' },
    avatarUrl: u.avatarUrl ?? '',
    bannerUrl: u.bannerUrl ?? '',
    accent: u.profileAccentColor ?? '',
    links: (u.profileLinks ?? []).map((l) => ({ platform: isProfilePlatform(l.platform) ? l.platform : 'website', url: l.url, label: l.label ?? '' })),
    status: u.profileCustomStatus ?? '',
    statusIcon: normalizeStatusEmoji(u.profileCustomStatusIcon) ?? DEFAULT_STATUS_ICON,
    frame: frameIdOf(u.profileAvatarFrame),
    isProfilePublic: u.isProfilePublic ?? true,
    isLibraryPublic: u.isLibraryPublic ?? true,
    isAnonymous: u.isAnonymous ?? false,
  }
}

const recentFrom = (u: Me): Recent => ({ avatars: u.recentAvatars ?? [], banners: u.recentBanners ?? [] })

/** The last emoji typed or pasted, so a second one replaces the first. */
function lastGrapheme(text: string): string {
  const parts = [...new Intl.Segmenter().segment(text.trim())]
  return parts[parts.length - 1]?.segment ?? ''
}

export function EditProfile() {
  const t = useT()
  const { token, me, back, reloadMe, fail } = useApp()
  const [loadError, setLoadError] = useState<string | null>(null)
  const needMe = !!token && !me
  useEffect(() => {
    if (needMe) reloadMe().catch((e: unknown) => setLoadError(fail(e)))
    // reloadMe and fail only read the current context; ask again only when the account goes missing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [needMe])

  const header = <PageHeader title={t('mobile.settings.editProfile')} onBack={back} />
  if (!token) return <>{header}<Notice title={t('mobile.settings.signInFirst')} body={t('mobile.edit.signInToEditYour')} /></>
  if (!me) {
    return (
      <>
        {header}
        {loadError ? <Notice title={t('mobile.edit.couldntLoadYourAccount')} body={loadError} retry={() => { setLoadError(null); reloadMe().catch((e: unknown) => setLoadError(fail(e))) }} /> : <Busy label={t('mobile.edit.loadingYourProfile')} />}
      </>
    )
  }
  return <>{header}<ProfileForm me={me} token={token} /></>
}

function ProfileForm({ me, token }: { me: Me; token: string }) {
  const i18n = useI18n()
  const { t } = i18n
  const { reloadMe, toast, fail } = useApp()
  const ent = profileEntitlements(me.perks, me.donationTier, me.isSupporter)
  const [base, setBase] = useState(() => draftFrom(me))
  const [draft, setDraft] = useState(base)
  const [recent, setRecent] = useState(() => recentFrom(me))
  const [pending, setPending] = useState<Pending>({ avatar: null, banner: null })
  const [crop, setCrop] = useState<{ file: File; kind: 'avatar' | 'banner' } | null>(null)
  const [busy, setBusy] = useState(false)
  const [say, setSay] = useState<Say>(null)
  // The platforms are names; only "Website" is a word.
  const platforms = useMemo(() => PLATFORM_OPTIONS.map((o) => (o.value === 'website' ? { ...o, label: t('mobile.edit.website') } : o)), [t])
  const countries = useMemo(() => countryOptions(i18n), [i18n])

  const dirty = JSON.stringify(draft) !== JSON.stringify(base) || pending.avatar !== null || pending.banner !== null
  const dirtyNow = useRef(dirty)
  dirtyNow.current = dirty

  // A fresher account (after a save, or the app reloading it) replaces the form, unless the player has unsaved edits.
  useEffect(() => {
    if (dirtyNow.current) return
    const next = draftFrom(me)
    setBase(next)
    setDraft(next)
    setRecent(recentFrom(me))
  }, [me])

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((d) => ({ ...d, [key]: value }))
  const setLocation = (patch: Partial<LocationDraft>) => setDraft((d) => ({ ...d, location: { ...d.location, ...patch } }))
  const setLink = (index: number, patch: Partial<ProfileLinkDraft>) => setDraft((d) => ({ ...d, links: d.links.map((l, i) => (i === index ? { ...l, ...patch } : l)) }))

  const forget = (url: string) => {
    if (url.startsWith('blob:')) URL.revokeObjectURL(url)
  }

  /** A picture waiting to be uploaded on Save, shown from its own bytes until then. */
  const stage = (kind: 'avatar' | 'banner', staged: Staged, preview: string) => {
    forget(draft[kind === 'avatar' ? 'avatarUrl' : 'bannerUrl'])
    setPending((p) => ({ ...p, [kind]: staged }))
    set(kind === 'avatar' ? 'avatarUrl' : 'bannerUrl', preview)
  }

  /** Set the picture to an existing address (a recent one, a stock banner) or none. */
  const choose = (kind: 'avatar' | 'banner', url: string) => {
    forget(draft[kind === 'avatar' ? 'avatarUrl' : 'bannerUrl'])
    setPending((p) => ({ ...p, [kind]: null }))
    set(kind === 'avatar' ? 'avatarUrl' : 'bannerUrl', url)
  }

  const pick = async (kind: 'avatar' | 'banner') => {
    let file: File | null
    try {
      file = await pickImage()
    } catch (e) {
      setSay({ msg: fail(e), ok: false })
      return
    }
    if (!file) return
    setSay(null)
    const mode = await classifyImage(file, ent.animated)
    if (mode === 'keep') {
      // A canvas holds one frame, so cropping would flatten it: it goes up as it is.
      stage(kind, { blob: file, animated: true }, URL.createObjectURL(file))
      setSay({ msg: t('mobile.edit.animationKeptSaveToApply'), ok: true })
      return
    }
    if (mode === 'flatten') setSay({ msg: t(ANIMATED_STILL_NOTICE), ok: false })
    setCrop({ file, kind })
  }

  const deleteRecent = async (type: 'avatar' | 'banner', url: string) => {
    try {
      const { user } = await acct<{ user?: Me | null }>(token, '/api/account/media/recent', { method: 'DELETE', body: { type, url } })
      setRecent((r) => ({
        avatars: type === 'avatar' ? (user?.recentAvatars ?? r.avatars.filter((u) => u !== url)) : r.avatars,
        banners: type === 'banner' ? (user?.recentBanners ?? r.banners.filter((u) => u !== url)) : r.banners,
      }))
      toast(t(type === 'avatar' ? 'mobile.edit.recentAvatarRemoved' : 'mobile.edit.recentBannerRemoved'))
    } catch (e) {
      toast(fail(e))
    }
  }

  const reset = () => {
    forget(draft.avatarUrl)
    forget(draft.bannerUrl)
    setDraft(base)
    setRecent(recentFrom(me))
    setPending({ avatar: null, banner: null })
    setSay(null)
  }

  const save = async () => {
    if (busy) return
    setBusy(true)
    setSay(null)
    try {
      let avatarUrl = draft.avatarUrl
      // A moving avatar goes up with its still first frame, which lists draw instead (kryo.to lib/avatar-source.ts).
      let avatarStillUrl: string | undefined
      if (pending.avatar) {
        avatarUrl = await uploadImage(token, pending.avatar.blob, 'avatar', pending.avatar.animated)
        if (pending.avatar.animated) {
          const still = await stillFrame(pending.avatar.blob).catch(() => null)
          if (still) avatarStillUrl = await uploadImage(token, still, 'avatar_still', false).catch(() => undefined)
        }
      }
      let bannerUrl = draft.bannerUrl
      if (pending.banner) bannerUrl = await uploadImage(token, pending.banner.blob, 'banner', pending.banner.animated)
      // Gated fields are only sent when held: the server refuses a perk the account lacks, and the status icon always has a value, so sending it would make the form unsaveable for everyone else.
      const { user } = await acct<{ user?: Me | null }>(token, '/api/account/profile', {
        method: 'PATCH',
        body: {
          displayName: draft.displayName,
          bio: draft.bio,
          profileLocation: draft.location,
          avatarUrl,
          ...(avatarStillUrl ? { avatarStillUrl } : {}),
          bannerUrl,
          ...(ent.accent ? { profileAccentColor: draft.accent.trim() || null } : {}),
          ...(ent.links ? { profileLinks: draft.links } : {}),
          ...(ent.status ? { profileCustomStatus: draft.status.trim() || null, profileCustomStatusIcon: draft.statusIcon } : {}),
          ...(ent.frame ? { profileAvatarFrame: draft.frame } : {}),
          isProfilePublic: draft.isProfilePublic,
          isLibraryPublic: draft.isLibraryPublic,
          isAnonymous: draft.isAnonymous,
        },
      })
      forget(draft.avatarUrl)
      forget(draft.bannerUrl)
      setPending({ avatar: null, banner: null })
      // The server normalises what it stores (trims, rewrites link addresses), so the saved copy is the one the form adopts.
      const next = user ? draftFrom(user) : { ...draft, avatarUrl, bannerUrl }
      setBase(next)
      setDraft(next)
      if (user) setRecent(recentFrom(user))
      setSay({ msg: t('mobile.edit.profileSaved'), ok: true })
      await reloadMe().catch(() => {})
    } catch (e) {
      setSay({ msg: fail(e), ok: false })
    } finally {
      setBusy(false)
    }
  }

  const shown = (url: string) => siteUrl(url) ?? ''
  const bannerSrc = draft.bannerUrl ? shown(draft.bannerUrl) : shown(defaultBannerFor(me.id ?? me.username))
  const initial = ([...(draft.displayName || me.username || '?')][0] ?? '?').toUpperCase()
  const hasCountry = draft.location.country !== ''
  const frameLabel = AVATAR_FRAMES.find((f) => f.id === draft.frame)?.name

  return (
    <div className="grid gap-4 px-4 pb-8 pt-4">
      <Panel title={t('mobile.edit.profilePreviewArtwork')}>
        <div className="kryo-radius overflow-hidden border border-border bg-card/60">
          <div className="relative aspect-[3/1] w-full overflow-hidden bg-secondary">
            <Pic src={bannerSrc} alt={t('mobile.edit.bannerPreview')} retry className="size-full" imgClassName="size-full object-cover object-center" />
            {draft.bannerUrl ? (
              <button type="button" onClick={() => choose('banner', '')} className="kryo-pill absolute right-2 top-2 flex items-center gap-1 bg-background/85 px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-destructive">
                <X className="size-3" /> {t('chat.security.remove')}
              </button>
            ) : null}
          </div>
          <div className="px-4 pb-4">
            {/* Over the banner: the banner's box is positioned, so a plain box pulled up under it is drawn beneath (Preview report #9). */}
            <div className="relative z-10 -mt-10 size-20 shrink-0 overflow-hidden rounded-full border-4 border-card bg-secondary shadow-lg">
              {draft.avatarUrl ? (
                <Pic src={shown(draft.avatarUrl)} alt={t('mobile.edit.avatarPreview')} cells={false} className="size-full" imgClassName="size-full object-cover" fallback={<span className="text-2xl font-bold text-muted-foreground">{initial}</span>} />
              ) : (
                <div className="grid size-full place-items-center text-2xl font-bold text-muted-foreground">{initial}</div>
              )}
            </div>
            <p className="mt-2 text-base font-bold text-foreground">{draft.displayName || me.username}</p>
            <p className="text-xs text-muted-foreground"><bdi>@{me.username}</bdi></p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button size="sm" onClick={() => void pick('avatar')}>
                <Camera className="size-3.5" /> {t('mobile.edit.uploadAvatar')}
              </Button>
              <Button size="sm" onClick={() => void pick('banner')}>
                <Camera className="size-3.5" /> {t('mobile.edit.uploadBanner')}
              </Button>
              {draft.avatarUrl ? (
                <Button size="sm" variant="danger" onClick={() => choose('avatar', '')}>
                  <X className="size-3.5" /> {t('mobile.edit.resetAvatar')}
                </Button>
              ) : null}
            </div>
          </div>
        </div>
      </Panel>

      {recent.avatars.length > 0 ? (
        <Panel title={t('mobile.edit.recentAvatars')}>
          <div className="flex flex-wrap items-center gap-3 pt-1">
            {recent.avatars.map((url) => {
              const active = draft.avatarUrl === url
              return (
                <div key={url} className="relative">
                  <button
                    type="button"
                    aria-label={t('mobile.edit.useThisAvatar')}
                    aria-pressed={active}
                    onClick={() => choose('avatar', url)}
                    className={cn('relative size-12 overflow-hidden rounded-full border-2', active ? 'border-primary ring-2 ring-primary/40' : 'border-border/80')}
                  >
                    <Pic src={shown(url)} cells={false} className="size-full" imgClassName="size-full object-cover" fallback={<ImageOff className="size-4" aria-label={t('viewer.notLoaded')} />} />
                    {active ? <Tick /> : null}
                  </button>
                  <button type="button" aria-label={t('mobile.edit.deleteFromRecents')} onClick={() => void deleteRecent('avatar', url)} className="absolute -right-1 -top-1 grid size-5 place-items-center rounded-full bg-destructive text-destructive-foreground shadow">
                    <X className="size-3" />
                  </button>
                </div>
              )
            })}
          </div>
        </Panel>
      ) : null}

      {recent.banners.length > 0 ? (
        <Panel title={t('mobile.edit.recentBanners')}>
          <div className="grid grid-cols-2 gap-2 pt-1">
            {recent.banners.map((url) => {
              const active = draft.bannerUrl === url
              return (
                <div key={url} className="relative">
                  <button
                    type="button"
                    aria-label={t('mobile.edit.useThisBanner')}
                    aria-pressed={active}
                    onClick={() => choose('banner', url)}
                    className={cn('kryo-radius relative aspect-[3/1] w-full overflow-hidden border-2', active ? 'border-primary ring-2 ring-primary/40' : 'border-border/80')}
                  >
                    <Pic src={shown(url)} className="size-full" imgClassName="size-full object-cover" />
                    {active ? <Tick /> : null}
                  </button>
                  <button type="button" aria-label={t('mobile.edit.deleteFromRecents')} onClick={() => void deleteRecent('banner', url)} className="kryo-pill absolute right-1 top-1 grid size-6 place-items-center bg-background/85 text-destructive">
                    <Trash2 className="size-3" />
                  </button>
                </div>
              )
            })}
          </div>
        </Panel>
      ) : null}

      <Panel title={t('mobile.edit.kryotoBanners')}>
        <p className="text-[11px] leading-relaxed text-muted-foreground">{t('mobile.edit.artBy', { artist: ART_CREDIT })}</p>
        <div className="grid grid-cols-2 gap-2 pt-1">
          {STOCK_BANNERS.map((b) => {
            const active = draft.bannerUrl === b.path
            const locked = b.animated && !ent.animated
            return (
              <button
                key={b.id}
                type="button"
                disabled={locked}
                aria-pressed={active}
                aria-label={locked ? t('mobile.edit.titleMovingBannersAreA', { title: b.title }) : b.title}
                onClick={() => choose('banner', b.path)}
                className={cn('kryo-radius relative aspect-[3/1] w-full overflow-hidden border-2 disabled:cursor-not-allowed', active ? 'border-primary ring-2 ring-primary/40' : 'border-border/80')}
              >
                <Pic src={shown(b.animated && locked ? ANIMATED_BANNER_STILL : b.path)} lazy className="size-full" imgClassName={cn('size-full object-cover', locked && 'opacity-50')} fallback={<span>{b.title}</span>} />
                {active ? <Tick /> : null}
                {b.animated ? (
                  <span className="kryo-pill absolute bottom-1 left-1 flex items-center gap-1 bg-background/85 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-foreground">
                    {locked ? <Lock className="size-2.5" /> : null}
                    {t('mobile.edit.animated')}
                  </span>
                ) : null}
              </button>
            )
          })}
        </div>
      </Panel>

      <FieldRow label={t('mobile.edit.displayName')} counter={`${draft.displayName.length} / ${DISPLAY_NAME_LIMIT}`}>
        <TextField value={draft.displayName} onChange={(v) => set('displayName', v)} max={DISPLAY_NAME_LIMIT} label={t('mobile.edit.displayName')} />
      </FieldRow>

      <Panel title={t('mobile.edit.locationOptional')}>
        <p className="text-[11px] leading-relaxed text-muted-foreground">{t('mobile.edit.shareAsMuchOrAs')}</p>
        <Dropdown value={draft.location.country} options={countries} label={t('mobile.edit.profileCountry')} onChange={(country) => (country ? setLocation({ country }) : set('location', { ...EMPTY_LOCATION }))} />
        <FieldRow label={t('mobile.edit.stateRegion')}>
          <TextField value={draft.location.state} onChange={(v) => setLocation({ state: v })} max={LOCATION_TEXT_LIMIT} disabled={!hasCountry} label={t('mobile.edit.stateOrRegion')} />
        </FieldRow>
        <FieldRow label={t('mobile.edit.city')}>
          <TextField value={draft.location.city} onChange={(v) => setLocation({ city: v })} max={LOCATION_TEXT_LIMIT} disabled={!hasCountry} label={t('mobile.edit.city')} />
        </FieldRow>
      </Panel>

      <FieldRow label={t('mobile.edit.bio')} hint={ent.bioLimit === BIO_LIMIT_DEFAULT ? t('mobile.edit.patronsGet', { limit: BIO_LIMIT_PATRON }) : undefined}>
        <RichField value={draft.bio} onChange={(v) => set('bio', v)} max={ent.bioLimit} rows={4} label={t('mobile.edit.bio')} placeholder={t('mobile.edit.aFewWordsAboutYou')} />
      </FieldRow>

      <Perk title={t('mobile.edit.profileAccentColour')} held={ent.accent} hint={t('mobile.edit.tintsYourProfileCardWith')}>
        <div className="flex flex-wrap items-center gap-2">
          {PROFILE_ACCENT_PRESETS.map((preset) => {
            const active = draft.accent.toLowerCase() === preset.hex.toLowerCase()
            return (
              <button
                key={preset.id}
                type="button"
                disabled={!ent.accent}
                aria-label={`${t(preset.name)} (${preset.hex})`}
                aria-pressed={active}
                onClick={() => set('accent', preset.hex)}
                className={cn('grid size-8 place-items-center rounded-full border-2', active ? 'border-foreground ring-2 ring-foreground/20' : 'border-transparent')}
                style={{ backgroundColor: preset.hex }}
              >
                {active ? <CheckIcon className="size-3.5" style={{ color: 'rgb(0 0 0 / 0.8)' }} /> : null}
              </button>
            )
          })}
        </div>
        <div className="flex items-center gap-2">
          <div className="w-28">
            <TextField value={draft.accent} onChange={(v) => set('accent', v)} max={7} placeholder="#f5f5f5" disabled={!ent.accent} label={t('mobile.edit.accentColourHex')} />
          </div>
          {draft.accent ? (
            <Button size="sm" variant="ghost" disabled={!ent.accent} onClick={() => set('accent', '')}>
              {t('settings.sounds.reset')}
            </Button>
          ) : null}
        </div>
      </Perk>

      <Perk title={t('mobile.edit.profileLinks')} held={ent.links} hint={t('mobile.edit.linksHint', { count: MAX_PROFILE_LINKS })}>
        {draft.links.map((link, i) => (
          <div key={i} className="kryo-radius grid gap-2 border border-border p-2.5">
            <div className="flex items-center justify-between gap-2">
              <Dropdown value={link.platform} options={platforms} size="sm" label={t('mobile.edit.linkPlatform', { n: i + 1 })} onChange={(platform) => setLink(i, { platform })} />
              <button type="button" aria-label={t('mobile.edit.removeLink')} disabled={!ent.links} onClick={() => set('links', draft.links.filter((_, at) => at !== i))} className="grid size-8 place-items-center text-muted-foreground">
                <X className="size-4" />
              </button>
            </div>
            <TextField value={link.url} onChange={(v) => setLink(i, { url: v })} placeholder={PLATFORM_INFO[link.platform].placeholder} inputMode="url" disabled={!ent.links} label={t('mobile.edit.linkAddress', { n: i + 1 })} />
            <TextField value={link.label} onChange={(v) => setLink(i, { label: v })} max={LINK_LABEL_LIMIT} placeholder={t('mobile.edit.labelOptional')} disabled={!ent.links} label={t('mobile.edit.linkLabel', { n: i + 1 })} />
          </div>
        ))}
        {draft.links.length < MAX_PROFILE_LINKS ? (
          <Button size="sm" disabled={!ent.links} className="justify-self-start" onClick={() => set('links', [...draft.links, { platform: 'steam', url: '', label: '' }])}>
            <Plus className="size-3.5" /> {t('mobile.edit.addProfileLink')}
          </Button>
        ) : null}
      </Perk>

      <Perk title={t('mobile.edit.avatarFrame')} held={ent.frame} hint={t('mobile.edit.pickAFrameToSit')}>
        <div className="grid grid-cols-2 gap-2">
          {AVATAR_FRAMES.map((f) => {
            const active = draft.frame === f.id
            return (
              <button
                key={f.id}
                type="button"
                disabled={!ent.frame}
                aria-pressed={active}
                onClick={() => set('frame', f.id)}
                className={cn('kryo-radius grid gap-0.5 border p-3 text-start', active ? 'border-primary bg-primary/5 ring-2 ring-primary/40' : 'border-border/80 bg-card/40')}
              >
                <span className="text-xs font-semibold text-foreground">{t(f.name)}</span>
                <span className="text-[10px] leading-tight text-muted-foreground">{t(f.description)}</span>
              </button>
            )
          })}
        </div>
        {ent.frame ? <Caption>{t('mobile.edit.chosenFrame', { name: frameLabel ? t(frameLabel) : '' })}</Caption> : null}
      </Perk>

      <Perk title={t('mobile.edit.customStatusTagline')} held={ent.status} hint={t('mobile.edit.shownUnderYourDisplayName')}>
        <div className="flex items-center gap-2">
          <div className="w-14 shrink-0 [&_input]:px-0 [&_input]:text-center [&_input]:text-base">
            <TextField
              value={draft.statusIcon}
              onChange={(v) => {
                if (v.trim() === '') return set('statusIcon', '')
                const emoji = lastGrapheme(v)
                if (isSingleEmoji(emoji)) set('statusIcon', normalizeStatusEmoji(emoji) ?? draft.statusIcon)
              }}
              disabled={!ent.status}
              placeholder="🙂"
              label={t('mobile.edit.statusEmoji')}
            />
          </div>
          <div className="min-w-0 flex-1">
            <TextField value={draft.status} onChange={(v) => set('status', v)} max={MAX_CUSTOM_STATUS_LENGTH} placeholder={t('mobile.edit.setACustomTaglineOr')} disabled={!ent.status} label={t('mobile.edit.customStatus')} />
          </div>
        </div>
        <div className="flex items-center justify-between">
          {draft.status ? (
            <Button size="sm" variant="ghost" disabled={!ent.status} onClick={() => set('status', '')}>
              {t('mobile.edit.clearStatus')}
            </Button>
          ) : (
            <span />
          )}
          <Caption>
            {draft.status.length} / {MAX_CUSTOM_STATUS_LENGTH}
          </Caption>
        </div>
      </Perk>

      <Panel title={t('mobile.edit.privacy')}>
        <ToggleRow label={t('mobile.edit.publicProfile')} hint={t('mobile.edit.anyoneCanViewKryoTo', { username: me.username })} checked={draft.isProfilePublic} onChange={(v) => set('isProfilePublic', v)} />
        <ToggleRow label={t('mobile.edit.showMyLibraryOnMy')} hint={t('mobile.edit.yourGameStatusesAndCounts')} checked={draft.isLibraryPublic} onChange={(v) => set('isLibraryPublic', v)} />
        <ToggleRow
          label={t('mobile.edit.anonymousMode')}
          hint={t('mobile.edit.hideYourNameAndAvatar')}
          checked={draft.isAnonymous}
          onChange={(v) => set('isAnonymous', v)}
        />
      </Panel>

      <LinkOut label={t('mobile.edit.viewMyProfile')} url={`${API}/user/${encodeURIComponent(me.username)}`} />

      <SaveBar dirty={dirty} busy={busy} onSave={() => void save()} onReset={reset} status={say} />

      {crop ? (
        <Cropper
          file={crop.file}
          shape={crop.kind === 'avatar' ? 'circle' : 'banner'}
          title={crop.kind === 'avatar' ? t('mobile.edit.editAvatar') : t('mobile.edit.editBanner')}
          onCancel={() => setCrop(null)}
          onApply={(blob, preview) => {
            stage(crop.kind, { blob, animated: false }, preview)
            setCrop(null)
          }}
        />
      ) : null}
    </div>
  )
}

/** The mark on the picture that is in use. */
function Tick() {
  return (
    <span className="absolute inset-0 grid place-items-center bg-background/50">
      <CheckIcon className="size-4 text-foreground" />
    </span>
  )
}

/** A perk-gated block: its controls render disabled, with the reason and a way to get the perk, until the account holds it. */
function Perk({ title, held, hint, children }: { title: string; held: boolean; hint: string; children: ReactNode }) {
  const t = useT()
  return (
    <Panel title={title}>
      {held ? null : (
        <div className="grid gap-2">
          <Caption className="flex items-center gap-1.5">
            <Lock className="size-3" /> {t('mobile.edit.supporterPerk')}
          </Caption>
          <LinkOut label={t('mobile.edit.seeThePerksOnKryo')} url={`${API}/perks`} />
        </div>
      )}
      <div className={cn('grid gap-2.5', !held && 'pointer-events-none opacity-50')} aria-disabled={!held}>
        {children}
      </div>
      <p className="text-[11px] leading-relaxed text-muted-foreground">{hint}</p>
    </Panel>
  )
}
