import { useEffect, useRef, useState } from 'react'
import { Busy, Button, Check, Dropdown, Segmented } from '@/ui'
import { PSEUDO, languageInfo } from '@/i18n/languages'
import { API, openExternal, type Me } from '@/mobile/auth'
import { useI18n } from '@/mobile/i18n'
import { useApp } from '@/mobile/context'
import { applyLook } from '@/mobile/look'
import { store } from '@/mobile/storage'
import type { PhoneLook } from '@/mobile/types'
import { acct } from '@/mobile/account/api'
import { FieldRow, Panel, SaveBar, Status } from '@/mobile/account/forms'
import { LookOptions } from '@/mobile/design'
import { useT } from '@/i18n'
import type { Translator } from '@/i18n/core'

/*
 * Choices and wording come from kryo.to: lib/palette.ts (PALETTE_OPTIONS),
 * lib/radius.ts (RADIUS_OPTIONS), lib/typeface.ts (TYPEFACE_OPTIONS),
 * lib/appearance.ts (APPEARANCE_THEMES, cleanAppearancePatch), lib/nsfw.ts
 * (modeFromAccount), lib/seasonal.ts (SEASONS, SEASON_IDS) and
 * components/auth/appearance-section.tsx. Left out on purpose: the web-only
 * Kryoto info pill, home greeting, haptics, aura and the desktop intro.
 */

type Theme = 'system' | 'light' | 'dark'
type Nsfw = 'hide' | 'blur' | 'show'
type Motion = 'full' | 'reduced'

const THEMES: { value: Theme; label: string; hint: string }[] = [
  { value: 'system', label: 'settings.look.system', hint: 'mobile.look.followThisDevicesLightOr' },
  { value: 'light', label: 'settings.look.light', hint: 'mobile.look.alwaysUseTheLightMode' },
  { value: 'dark', label: 'settings.look.dark', hint: 'mobile.look.alwaysUseTheDarkMode' },
]
const PALETTES = [
  { value: 'monochrome', label: 'mobile.look.monochrome', hint: 'mobile.look.blackWhiteAndGrey' },
  { value: 'oled', label: 'mobile.look.black', hint: 'mobile.look.nearBlackBackgroundsInDark' },
  { value: 'amber', label: 'mobile.look.amber', hint: 'mobile.look.amberAndBrown' },
  { value: 'emerald', label: 'mobile.look.green', hint: 'mobile.look.greenTextAndBackgrounds' },
  { value: 'nord', label: 'mobile.look.slate', hint: 'mobile.look.mutedBlueAndGrey' },
  { value: 'sepia', label: 'mobile.look.sepia', hint: 'mobile.look.brownAndCream' },
  { value: 'blossom', label: 'mobile.look.pink', hint: 'mobile.look.pinkAndMauve' },
] as const
const TYPEFACES = [
  { value: 'regular', label: 'Teletext', hint: 'mobile.look.thePixelFontDefault' },
  { value: 'mono', label: 'Mono', hint: 'mobile.look.monoHint' },
] as const
const RADII = [
  { value: 'sharp', label: 'mobile.look.sharp', hint: 'mobile.look.squareCorners' },
  { value: 'soft', label: 'mobile.look.soft', hint: 'mobile.look.slightlyRoundedCorners' },
  { value: 'rounded', label: 'mobile.look.rounded', hint: 'mobile.look.roundedCorners' },
  { value: 'round', label: 'mobile.look.round', hint: 'mobile.look.rounderCornersAndPillShaped' },
  { value: 'pill', label: 'mobile.look.pill', hint: 'mobile.look.theRoundestCornersAndButtons' },
] as const
const MOTIONS: { value: Motion; label: string; hint: string }[] = [
  { value: 'full', label: 'settings.page.full', hint: 'mobile.look.enableTransitionsAndButtonAnimations' },
  { value: 'reduced', label: 'mobile.look.reduced', hint: 'mobile.look.fewerAnimationsOnKryoTo' },
]
const NSFW: { value: Nsfw; label: string; hint: string }[] = [
  { value: 'hide', label: 'game.discord.hide', hint: 'mobile.look.adultGamesAreLeftOff' },
  { value: 'blur', label: 'mobile.look.blur', hint: 'mobile.look.coversAreBlurredEverywhereAnd' },
  { value: 'show', label: 'game.discord.show', hint: 'mobile.look.adultGamesAndTheirCovers' },
]
const SEASON_MODES = [
  { value: 'auto', label: 'mobile.look.automaticEachYear' },
  { value: 'off', label: 'game.properties.off' },
] as const
const SEASONS = [
  { id: 'halloween', label: 'mobile.look.halloween', schedule: 'mobile.look.october1To31Every', description: 'mobile.look.pumpkinOrangeCobwebsAndA' },
  { id: 'christmas', label: 'mobile.look.christmas', schedule: 'mobile.look.december1To26Every', description: 'mobile.look.evergreenAccentsWarmLightsAnd' },
  { id: 'new-year', label: 'mobile.look.newYear', schedule: 'mobile.look.december27ToJanuary7', description: 'mobile.look.aCountdownToMidnightAn' },
  { id: 'valentine', label: 'mobile.look.valentinesDay', schedule: 'mobile.look.february10To14Every', description: 'mobile.look.roseAccentsAndFloatingHearts' },
  { id: 'easter', label: 'mobile.look.easter', schedule: 'mobile.look.goodFridayToEasterMonday', description: 'mobile.look.freshSpringColorsAndDrifting' },
  { id: 'winter', label: 'mobile.look.winter', schedule: 'mobile.look.january8ToFebruary9', description: 'mobile.look.icyBlueAccentsAndSoft' },
] as const

type Look = { theme: Theme; palette: string; typeface: string; radius: string; motion: Motion; nsfw: Nsfw }
type Seasons = { mode: 'auto' | 'off'; disabled: string[] }

const pick = <T extends string>(value: unknown, allowed: readonly T[], fallback: T): T => (allowed.includes(value as T) ? (value as T) : fallback)

function lookFromMe(me: Me | null): Look {
  return {
    // Desktop's effectiveLook falls back to dark for an account that never chose.
    theme: pick(me?.appearanceTheme, ['system', 'light', 'dark'] as const, 'dark'),
    palette: pick(me?.appearancePalette, PALETTES.map((p) => p.value), 'monochrome'),
    typeface: pick(me?.appearanceTypeface, ['regular', 'mono'] as const, 'regular'),
    radius: pick(me?.appearanceRadius, RADII.map((r) => r.value), 'pill'),
    motion: me?.appearanceMotion === 'reduced' ? 'reduced' : 'full',
    nsfw: me?.appearanceNsfwHide ? 'hide' : me?.appearanceNsfwBlur === false ? 'show' : 'blur',
  }
}


/** The phone's own look, so a save shows at once. 'system' is settled by this device, since the phone's applyLook only knows light and dark. */
function toPhoneLook(look: Look, seasons: Seasons | null): PhoneLook {
  const dark = look.theme === 'system' ? matchMedia('(prefers-color-scheme: dark)').matches : look.theme === 'dark'
  const current = store.look()?.season ?? null
  const season = current && seasons && seasons.mode === 'auto' && !seasons.disabled.includes(current) ? current : null
  return { theme: dark ? 'dark' : 'light', palette: look.palette, radius: look.radius, font: look.typeface === 'mono' ? 'mono' : 'teletext', season, reducedMotion: look.motion === 'reduced' }
}

/** A list's options with their words: `label` and `hint` in the lists above are message keys, or a font's own name. */
const worded = <V extends string>(t: Translator['t'], options: readonly { value: V; label: string }[]) => options.map((o) => ({ value: o.value, label: t(o.label) }))

const hintOf = <O extends { value: string; hint: string }>(t: Translator['t'], options: readonly O[], value: string) => {
  const hint = options.find((o) => o.value === value)?.hint
  return hint ? t(hint) : undefined
}

/**
 * Kryoto's language on the K// account, the same setting as kryo.to's and
 * Kryoto Desktop's, saved at once (src/mobile/i18n.tsx draws in it). Shown
 * once the account's `languages` flag is on; only languages staff opened are
 * offered, plus the one already chosen.
 */
function LanguagePanel() {
  const { token, fail } = useApp()
  const { t, enabled, account, offered, machine, setAccount, language } = useI18n()
  const [busy, setBusy] = useState(false)
  // 'saved' is drawn at render time, so it is in the language just chosen.
  const [status, setStatus] = useState<{ msg: string; ok: boolean } | 'saved' | null>(null)
  if (!enabled) return null
  const codes = offered.filter((c) => c !== PSEUDO.code)
  if (account !== 'auto' && !codes.includes(account)) codes.push(account)
  const options = [
    { value: 'auto', label: t('settings.language.device') },
    ...codes.map((code) => ({
      value: code,
      label: languageInfo(code)?.name ?? code,
      hint: [languageInfo(code)?.english, machine.includes(code) ? t('settings.language.machine') : null].filter(Boolean).join(' · ') || undefined,
    })),
  ]
  async function choose(next: string) {
    if (next === account) return
    setBusy(true)
    setStatus(null)
    try {
      await acct(token, '/api/account/ui-preferences', { method: 'PATCH', body: { language: next } })
      setAccount(next)
      setStatus('saved')
    } catch (e) {
      setStatus({ msg: fail(e), ok: false })
    }
    setBusy(false)
  }
  return (
    <Panel title={t('settings.language.title')}>
      <p className="text-xs leading-relaxed text-muted-foreground">{t('settings.language.accountHint')}</p>
      <Dropdown label={t('settings.language.title')} value={account} options={options} onChange={(v) => void choose(v)} />
      {busy ? <Busy className="size-3" /> : status === 'saved' ? <Status msg={t('settings.language.saved')} ok /> : <Status msg={status?.msg} ok={status?.ok} />}
      {language !== 'en' && !offered.includes(language) ? <p className="text-[11px] leading-relaxed text-muted-foreground">{t('settings.language.notOpen')}</p> : null}
      {machine.includes(language) ? <p className="text-[11px] leading-relaxed text-muted-foreground">{t('settings.language.machineNote')}</p> : null}
      <Button className="w-fit" onClick={() => void openExternal(`${API}/translate`)}>
        {t('settings.language.helpTranslate')}
      </Button>
    </Panel>
  )
}

/** Settings > Appearance: what the account looks like everywhere, saved to kryo.to and applied on this phone. */
export function AppearanceTab() {
  const t = useT()
  const { token, me, link, reloadMe, fail } = useApp()

  const [saved, setSaved] = useState<Look>(() => lookFromMe(me))
  const [look, setLook] = useState<Look>(saved)
  const [savedSeasons, setSavedSeasons] = useState<Seasons | null>(null)
  const [seasons, setSeasons] = useState<Seasons | null>(null)
  const [seasonError, setSeasonError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState<{ msg: string; ok: boolean } | null>(null)

  // The account is the source of truth: take it again whenever it reloads, but never over an edit in progress.
  const dirtyRef = useRef(false)
  useEffect(() => {
    if (dirtyRef.current) return
    const next = lookFromMe(me)
    setSaved(next)
    setLook(next)
  }, [me])

  useEffect(() => {
    let live = true
    acct<{ preferences?: { seasonalMode?: string; disabledSeasons?: string[] } }>(token, '/api/account/ui-preferences')
      .then((r) => {
        if (!live) return
        const next: Seasons = { mode: r.preferences?.seasonalMode === 'off' ? 'off' : 'auto', disabled: r.preferences?.disabledSeasons ?? [] }
        setSavedSeasons(next)
        setSeasons(next)
      })
      .catch((e) => live && setSeasonError(fail(e)))
    return () => {
      live = false
    }
    // fail only reads fresh context; the preferences load once per mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token])

  const lookDirty = look.theme !== saved.theme || look.palette !== saved.palette || look.typeface !== saved.typeface || look.radius !== saved.radius || look.motion !== saved.motion || look.nsfw !== saved.nsfw
  const seasonsDirty = seasons !== null && savedSeasons !== null && (seasons.mode !== savedSeasons.mode || [...seasons.disabled].sort().join() !== [...savedSeasons.disabled].sort().join())
  const dirty = lookDirty || seasonsDirty
  dirtyRef.current = dirty

  const set = <K extends keyof Look>(key: K, value: Look[K]) => {
    setStatus(null)
    setLook((l) => ({ ...l, [key]: value }))
  }
  const setSeasonMode = (mode: Seasons['mode']) => {
    setStatus(null)
    setSeasons((s) => (s ? { ...s, mode } : s))
  }
  const toggleSeason = (id: string, on: boolean) => {
    setStatus(null)
    setSeasons((s) => (s ? { ...s, disabled: on ? s.disabled.filter((d) => d !== id) : [...s.disabled.filter((d) => d !== id), id] } : s))
  }

  function reset() {
    setLook(saved)
    setSeasons(savedSeasons)
    setStatus(null)
  }

  async function save() {
    setBusy(true)
    setStatus(null)
    let lookSaved = saved
    let seasonsSaved = savedSeasons
    let failure: string | null = null
    if (lookDirty) {
      try {
        await acct(token, '/api/account/appearance', {
          method: 'PATCH',
          body: { theme: look.theme, palette: look.palette, typeface: look.typeface, radius: look.radius, motion: look.motion, nsfwBlur: look.nsfw !== 'show', nsfwHide: look.nsfw === 'hide' },
        })
        lookSaved = look
        setSaved(look)
      } catch (e) {
        failure = fail(e)
      }
    }
    if (seasonsDirty && seasons) {
      try {
        await acct(token, '/api/account/ui-preferences', { method: 'PATCH', body: { seasonalMode: seasons.mode, disabledSeasons: seasons.disabled } })
        seasonsSaved = seasons
        setSavedSeasons(seasons)
      } catch (e) {
        failure = failure ?? fail(e)
      }
    }
    if (lookSaved !== saved || seasonsSaved !== savedSeasons) {
      const phone = toPhoneLook(lookSaved, seasonsSaved)
      store.setLook(phone)
      applyLook(phone)
      dirtyRef.current = false
      await reloadMe().catch(() => {})
    }
    setStatus(failure ? { msg: failure, ok: false } : { msg: t('mobile.look.appearanceSavedToYourK'), ok: true })
    setBusy(false)
  }

  return (
    <>
      <p className="text-xs leading-relaxed text-muted-foreground">{t('mobile.look.chooseHowKryotoLooksEverywhere')}</p>
      {link.snapshot?.look ? <p className="text-[11px] leading-relaxed text-muted-foreground">{t('mobile.look.whileThisPhoneIsLinked')}</p> : null}

      <LanguagePanel />

      {/* Design and its options apply and save at once; the rest below waits for Save. */}
      <LookOptions />

      <Panel title={t('mobile.look.seasonalStyles')}>
        <p className="text-xs leading-relaxed text-muted-foreground">
          {t('mobile.look.eachStyleArrivesOnIts')}
        </p>
        {seasons ? (
          <>
            <Segmented label={t('mobile.look.seasonalStyles')} value={seasons.mode} options={worded(t, SEASON_MODES)} onChange={setSeasonMode} />
            <div className="grid gap-3">
              {SEASONS.map((s) => (
                <div key={s.id} className="grid gap-1 border-b border-border pb-3 last:border-b-0 last:pb-0">
                  <Check checked={!seasons.disabled.includes(s.id)} onChange={(on) => toggleSeason(s.id, on)} label={t(s.label)} />
                  <p className="ps-[1.625rem] text-[11px] leading-relaxed text-muted-foreground">
                    {t(s.schedule)}. {t(s.description)}
                  </p>
                </div>
              ))}
            </div>
          </>
        ) : seasonError ? (
          <Status msg={seasonError} />
        ) : (
          <p className="flex items-center gap-2 text-[11px] text-muted-foreground">
            <Busy className="size-3" /> {t('mobile.look.loadingYourSeasonalStyles')}
          </p>
        )}
      </Panel>

      <Panel title={t('mobile.look.look')}>
        <FieldRow label={t('settings.look.mode')} hint={hintOf(t, THEMES, look.theme)}>
          <Segmented label={t('settings.look.mode')} value={look.theme} options={worded(t, THEMES)} onChange={(v) => set('theme', v)} />
        </FieldRow>
        <FieldRow label={t('mobile.look.palette')} hint={hintOf(t, PALETTES, look.palette)}>
          <Segmented label={t('mobile.look.palette')} value={look.palette} options={worded(t, PALETTES)} onChange={(v) => set('palette', v)} />
        </FieldRow>
        <FieldRow label={t('mobile.look.typeface')} hint={hintOf(t, TYPEFACES, look.typeface)}>
          <Segmented label={t('mobile.look.typeface')} value={look.typeface} options={TYPEFACES.map((f) => ({ value: f.value, label: f.label }))} onChange={(v) => set('typeface', v)} />
        </FieldRow>
        <FieldRow label={t('mobile.look.corners')} hint={hintOf(t, RADII, look.radius)}>
          <Segmented label={t('mobile.look.corners')} value={look.radius} options={worded(t, RADII)} onChange={(v) => set('radius', v)} />
        </FieldRow>
        <FieldRow label={t('settings.page.motion')} hint={hintOf(t, MOTIONS, look.motion)}>
          <Segmented label={t('settings.page.motion')} value={look.motion} options={worded(t, MOTIONS)} onChange={(v) => set('motion', v)} />
        </FieldRow>
        <FieldRow label={t('mobile.look.adultNsfwGames')} hint={hintOf(t, NSFW, look.nsfw)}>
          <Segmented label={t('mobile.look.adultGames')} value={look.nsfw} options={worded(t, NSFW)} onChange={(v) => set('nsfw', v)} />
        </FieldRow>
      </Panel>

      <SaveBar dirty={dirty} busy={busy} onSave={() => void save()} onReset={reset} status={status} />
    </>
  )
}
