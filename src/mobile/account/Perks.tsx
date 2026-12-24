import { useCallback, useEffect, useState } from 'react'
import { Button, Caption } from '@/ui'
import { cn } from '@/lib/utils'
import { API } from '@/mobile/auth'
import { ApiError } from '@/mobile/net'
import { useApp } from '@/mobile/context'
import { Busy, Chip, Notice, PageHeader, Strip } from '@/mobile/parts'
import { LinkOut, Panel, Status } from '@/mobile/account/forms'
import { TEXT_EFFECT_LABEL, loadPerks, setNameEffect, type PerkRow, type PerksView } from '@/mobile/account/perks-api'
import { useI18n } from '@/i18n'
import { type Translator, formatNumber } from '@/i18n/core'
import { dateLocale } from '@/mobile/format'

type State = { kind: 'loading' } | { kind: 'ready'; view: PerksView } | { kind: 'missing' } | { kind: 'error'; message: string }

const day = (language: string, iso: string) => new Date(iso).toLocaleDateString(dateLocale(language), { day: 'numeric', month: 'short', year: 'numeric' })
const usd = (n: number) => `$${Number.isInteger(n) ? n : n.toFixed(2)}`
const effectLabel = (id: string) => TEXT_EFFECT_LABEL[id] ?? id

function badge({ t, language }: Pick<Translator, 't' | 'language'>, p: PerkRow): { text: string; on: boolean } {
  if (p.held && p.fromRank) return { text: t('mobile.perks.fromRank'), on: true }
  if (p.held && p.boughtUntil) return { text: t('mobile.perks.until', { date: day(language, p.boughtUntil) }), on: true }
  if (p.held) return { text: t('mobile.perks.held'), on: true }
  return { text: t('mobile.perks.locked', { rank: p.tierName }), on: false }
}

export function Perks() {
  const i18n = useI18n()
  const { t, language } = i18n
  const { token, back, reloadMe, fail } = useApp()
  const [state, setState] = useState<State>({ kind: 'loading' })
  const [effect, setEffect] = useState<string | null>(null)
  const [picking, setPicking] = useState(false)
  const [pickStatus, setPickStatus] = useState<{ msg: string; ok: boolean } | null>(null)

  const load = useCallback(() => {
    if (!token) return
    setState({ kind: 'loading' })
    loadPerks(token)
      .then((view) => {
        setEffect(view.nameEffect)
        setState({ kind: 'ready', view })
      })
      .catch((e) => {
        if (e instanceof ApiError && (e.status === 404 || e.status === 405)) setState({ kind: 'missing' })
        else setState({ kind: 'error', message: fail(e) })
      })
  }, [token, fail])

  useEffect(load, [load])

  const pick = async (next: string | null) => {
    if (!token || picking || next === effect) return
    setPicking(true)
    setPickStatus(null)
    try {
      const out = await setNameEffect(token, next)
      setEffect(out.effect)
      setPickStatus({ msg: out.effect ? t('mobile.perks.nameNowUses', { effect: effectLabel(out.effect) }) : t('mobile.perks.nameEffectRemoved'), ok: true })
      await reloadMe()
    } catch (e) {
      setPickStatus({ msg: fail(e), ok: false })
    } finally {
      setPicking(false)
    }
  }

  const perksUrl = `${API}/perks`
  const header = <PageHeader title={t('mobile.perks.perks')} onBack={back} />

  if (!token) return <>{header}<Notice title={t('mobile.settings.signInFirst')} body={t('mobile.perks.yourPerksBelongToYour')} /></>
  if (state.kind === 'loading') return <>{header}<Busy label={t('mobile.perks.loadingYourPerks')} /></>
  if (state.kind === 'missing') {
    return (
      <>
        {header}
        <Notice title={t('mobile.perks.perksArentAvailableInThe')} body={t('mobile.perks.openThemOnKryoTo')}>
          <LinkOut label={t('mobile.perks.openPerksOnKryoTo')} url={perksUrl} />
        </Notice>
      </>
    )
  }
  if (state.kind === 'error') return <>{header}<Notice title={t('mobile.perks.couldNotLoadYourPerks')} body={state.message} retry={load} /></>

  const { view } = state
  const tierName = view.perks.find((p) => p.tier === view.tier)?.tierName ?? view.tier
  const trialsOn = view.trials.allowance > 0

  return (
    <>
      {header}
      <div className="grid gap-4 px-4 pb-8 pt-4">
        <section className="kryo-radius grid gap-1 border border-border bg-card p-4">
          <Caption>{t('mobile.perks.supporterRank')}</Caption>
          <p className="text-lg font-bold text-foreground">{tierName ?? t('mobile.perks.noRankYet')}</p>
          <p className="text-xs text-muted-foreground">
            {view.expiresAt
              ? t('mobile.perks.givenUntil', { amount: usd(view.totalUsd), date: day(language, view.expiresAt) })
              : t('mobile.perks.given', { amount: usd(view.totalUsd) })}
          </p>
          {view.next ? (
            <p className="text-xs text-muted-foreground">
              {t('mobile.perks.nextRank', { rank: view.next.name, amount: usd(view.next.at) })}
            </p>
          ) : (
            <p className="text-xs text-muted-foreground">{t('mobile.perks.youAreAtTheTop')}</p>
          )}
        </section>

        <div className="grid grid-cols-2 gap-3">
          <div className="kryo-radius grid gap-1 border border-border bg-card p-4">
            <Caption>Kryos</Caption>
            <p className="text-lg font-bold text-foreground">{formatNumber(language, view.kryos)}</p>
          </div>
          <div className="kryo-radius grid gap-1 border border-border bg-card p-4">
            <Caption>{t('mobile.perks.reputation')}</Caption>
            <p className="text-lg font-bold text-foreground">{formatNumber(language, view.rep)}</p>
          </div>
        </div>
        <LinkOut label={t('mobile.perks.kryosShop')} url={perksUrl} />

        <Panel title={t('mobile.perks.yourPerks')}>
          <ul className="grid gap-2">
            {view.perks.map((p) => {
              const b = badge(i18n, p)
              return (
                <li key={p.id} className="kryo-radius grid gap-1 border border-border bg-card px-3 py-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-foreground">{p.label}</span>
                    <span className={cn('kryo-pill shrink-0 border px-2 py-0.5 text-[10px] font-bold uppercase', b.on ? 'border-success text-success' : 'border-border text-muted-foreground')}>
                      {b.text}
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed text-muted-foreground">{p.text}</p>
                </li>
              )
            })}
          </ul>
        </Panel>

        <Panel title={t('mobile.perks.nameEffect')}>
          {view.effects.length ? (
            <>
              <Caption>{t('mobile.perks.dressesYourNameAcrossKryo')}</Caption>
              <Strip>
                <Chip active={effect === null} onClick={() => void pick(null)}>{t('kdn.parts.none')}</Chip>
                {view.effects.map((id) => (
                  <Chip key={id} active={effect === id} onClick={() => void pick(id)}>
                    {effectLabel(id)}
                  </Chip>
                ))}
              </Strip>
              {picking ? <Caption>{t('mobile.perks.saving')}</Caption> : null}
              <Status msg={pickStatus?.msg} ok={pickStatus?.ok} />
            </>
          ) : (
            <Caption>{t('mobile.perks.nameEffectsAreASupporter')}</Caption>
          )}
        </Panel>

        <Panel title={t('mobile.perks.deliveryTrials')}>
          {trialsOn ? (
            <p className="text-xs text-foreground">
              {view.trials.nextBackAt
                ? t('mobile.perks.trialsUsedNext', { used: view.trials.used, allowance: view.trials.allowance, date: day(language, view.trials.nextBackAt) })
                : t('mobile.perks.trialsUsed', { used: view.trials.used, allowance: view.trials.allowance })}
              {view.trials.live ? ` ${t('mobile.perks.trialRunning')}` : ''}
            </p>
          ) : (
            <Caption>{t('mobile.perks.yourRankHasNoWeekly')}</Caption>
          )}
          <LinkOut label={t('mobile.perks.deliveryTrials')} url={perksUrl} />
        </Panel>

        <Panel title={t('shell.webView.moreOnKryoto')}>
          <LinkOut label={t('mobile.perks.sponsorPriority')} url={perksUrl} />
          <Button variant="ghost" onClick={load}>{t('game.properties.refresh')}</Button>
        </Panel>
      </div>
    </>
  )
}
