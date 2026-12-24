import { useCallback, useEffect, useState } from 'react'
import { AlertTriangle, Check as CheckIcon, Heart, ImageOff, Trophy, Upload, X } from '@/ui/pixel-icons'
import { PictureThumb, PictureViewer } from '@/ui/PictureViewer'
import { Busy, Button, Caption, Check, Dropdown, IconButton, Segmented } from '@/ui'
import { API, type Me } from '@/mobile/auth'
import { useApp } from '@/mobile/context'
import { acct, FLUXER_INVITE_URL } from '@/mobile/account/api'
import { pickImage, uploadImage } from '@/mobile/account/media'
import { FieldRow, LinkOut, Panel, RichField, Status, TextField } from '@/mobile/account/forms'
import { T, useT } from '@/i18n'
import type { Translator } from '@/i18n/core'

/** The Support tab: donation claims and the donor board, and the achievements saved to the account. */
export function SupportTab() {
  const { token, me } = useApp()
  if (!token || !me) return null
  return (
    <div className="grid gap-5">
      <DonationsPanel me={me} />
      <AchievementsPanel />
    </div>
  )
}

/* ── Donations (components/auth/settings-client.tsx DonationSection + components/donation-claim-form.tsx) ── */

// lib/donations.ts
const DONATION_CHAINS = ['monero', 'bitcoin', 'litecoin', 'ethereum', 'other'] as const
const TICKER: Partial<Record<(typeof DONATION_CHAINS)[number], string>> = { monero: 'XMR', bitcoin: 'BTC', litecoin: 'LTC', ethereum: 'ETH' }
type DonationChain = (typeof DONATION_CHAINS)[number]
/** Names, and one message key: draw them with `chainWord`. */
const DONATION_CHAIN_LABEL: Record<DonationChain, string> = {
  monero: 'Monero',
  bitcoin: 'Bitcoin',
  litecoin: 'Litecoin',
  ethereum: 'Ethereum',
  other: 'mobile.support.otherCoin',
}
const chainWord = (t: Translator['t'], chain: DonationChain) => (chain === 'other' ? t(DONATION_CHAIN_LABEL.other) : DONATION_CHAIN_LABEL[chain])
type DonationMethod = 'crypto' | 'kofi'

type DonationClaim = {
  id: string
  method: DonationMethod
  chain: string | null
  reference: string | null
  amountText: string | null
  amountUsd: number | null
  proofUrl: string | null
  message: string | null
  status: 'pending' | 'approved' | 'rejected'
  reviewNote: string | null
  createdAt: string
  leaderboardOptOut: boolean
  showAmount: boolean
}

type DonationsData = { claims?: DonationClaim[] }


/** lib/snowflake.ts formatKryoId */
const formatKryoId = (id: string) => id.replace(/\B(?=(\d{4})+(?!\d))/g, ' ')

const MAX_PROOF_BYTES = 8 * 1024 * 1024
/** The note's limit in kryo.to's own claim form (components/donation-claim-form.tsx). */
const MESSAGE_MAX = 1000

function DonationsPanel({ me }: { me: Me }) {
  const t = useT()
  const { token, toast, fail } = useApp()
  const [claims, setClaims] = useState<DonationClaim[]>([])
  const [optOut, setOptOut] = useState(false)
  const [showAmount, setShowAmount] = useState(false)
  const [prefBusy, setPrefBusy] = useState(false)
  const [prefStatus, setPrefStatus] = useState<string | null>(null)

  const applyApproved = (list: DonationClaim[]) => {
    const approved = list.find((c) => c.status === 'approved')
    if (approved) {
      setOptOut(approved.leaderboardOptOut)
      setShowAmount(approved.showAmount)
    }
  }

  useEffect(() => {
    let alive = true
    acct<DonationsData>(token, '/api/account/donations')
      .then((data) => {
        if (!alive) return
        const list = data.claims ?? []
        setClaims(list)
        applyApproved(list)
      })
      .catch((e) => alive && fail(e))
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token])

  const hasApproved = claims.some((c) => c.status === 'approved')

  const updatePreferences = async (nextOptOut: boolean, nextShow: boolean) => {
    const before = { optOut, showAmount }
    setPrefBusy(true)
    setPrefStatus(null)
    setOptOut(nextOptOut)
    setShowAmount(nextShow)
    try {
      await acct(token, '/api/account/donations', { method: 'PATCH', body: { leaderboardOptOut: nextOptOut, showAmount: nextShow } })
      toast(t('mobile.support.leaderboardPreferencesUpdated'))
    } catch (e) {
      setOptOut(before.optOut)
      setShowAmount(before.showAmount)
      setPrefStatus(fail(e) || t('mobile.support.couldNotUpdatePreferences'))
    } finally {
      setPrefBusy(false)
    }
  }

  return (
    <Panel title={t('mobile.support.claimADonation')}>
      <div className="kryo-radius flex items-center gap-3 border border-primary/40 bg-primary/5 p-3">
        <Heart className="size-4 shrink-0 text-primary" aria-hidden />
        <span className="text-xs leading-relaxed text-muted-foreground">
          <T k="mobile.support.perksLine" tags={{ b: (c) => <span className="font-bold text-foreground">{c}</span> }} />
        </span>
      </div>
      <LinkOut label={t('mobile.support.yourKryosAndPerksOn')} url={`${API}/perks`} />

      <p className="text-xs leading-relaxed text-muted-foreground">
        <T k="mobile.support.claimFor" vars={{ id: me.id ? formatKryoId(me.id) : me.username }} tags={{ b: (c) => <span className="text-foreground">{c}</span> }} />
      </p>

      <ClaimForm
        credited={hasApproved ? { leaderboardOptOut: optOut, showAmount } : null}
        onSent={(claim) => {
          setClaims((prev) => [claim, ...prev])
          if (claim.status === 'approved') applyApproved([claim])
        }}
      />

      {hasApproved || me.isSupporter ? <FluxerRole linked={me.fluxerName ?? null} /> : null}

      {hasApproved ? (
        <div className="kryo-radius grid gap-3 border border-border bg-card p-4">
          <p className="text-xs font-bold uppercase tracking-wider text-foreground">{t('mobile.support.leaderboardVisibility')}</p>
          <p className="text-xs leading-relaxed text-muted-foreground">
            {t('mobile.support.yourContributionStaysOnThe')}
          </p>
          <Check checked={!optOut} disabled={prefBusy} onChange={(on) => void updatePreferences(!on, showAmount)} label={t('mobile.support.showMyNameOnThe')} />
          <Check checked={showAmount} disabled={optOut || prefBusy} onChange={(on) => void updatePreferences(optOut, on)} label={<span className="text-muted-foreground">{t('mobile.support.displayTotalContributedAmount')}</span>} />
          <Status msg={prefStatus} />
        </div>
      ) : null}

      {claims.length > 0 ? (
        <div className="grid gap-3 border-t border-border pt-4">
          <p className="text-xs font-bold uppercase tracking-wider text-foreground">{t('mobile.support.yourClaims')}</p>
          <div className="grid gap-2.5">
            {claims.map((c) => (
              <ClaimRow key={c.id} claim={c} />
            ))}
          </div>
        </div>
      ) : null}
    </Panel>
  )
}

function ClaimRow({ claim: c }: { claim: DonationClaim }) {
  const t = useT()
  const date = new Date(c.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
  if (c.status === 'approved') {
    return (
      <div className="kryo-radius border border-border bg-secondary/30 p-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold text-foreground">
            <CheckIcon className="size-4 text-primary" />
            {t('mobile.support.donationConfirmed')}
          </div>
          <Caption>{date}</Caption>
        </div>
        <p className="mt-2 text-xs text-muted-foreground">
          <T
            k="mobile.support.method"
            vars={{ method: c.method === 'kofi' ? 'Ko-fi' : c.chain ? (chainWord(t, c.chain as DonationChain) ?? c.chain) : t('mobile.support.crypto') }}
            tags={{ b: (x) => <strong className="text-foreground">{x}</strong> }}
          />
          {c.amountUsd != null ? (
            <>
              {' · '}
              <T k="mobile.support.credited" vars={{ amount: `$${c.amountUsd.toFixed(2)}` }} tags={{ b: (x) => <strong className="font-mono text-foreground">{x}</strong> }} />
            </>
          ) : null}
        </p>
      </div>
    )
  }
  if (c.status === 'rejected') {
    return (
      <div className="kryo-radius border border-destructive/40 bg-destructive/5 p-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold text-destructive">
            <AlertTriangle className="size-4" />
            {t('mobile.support.claimTurnedDown')}
          </div>
          <Caption>{date}</Caption>
        </div>
        <p className="mt-1.5 text-xs leading-relaxed text-destructive/90">{c.reviewNote || t('mobile.support.theSubmittedDetailsCouldNot')}</p>
      </div>
    )
  }
  return (
    <div className="kryo-radius border border-border bg-card p-3.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-semibold text-muted-foreground">
          <Busy className="size-3.5 text-primary" />
          {t('mobile.support.waitingForStaffReview')}
        </div>
        <Caption>{date}</Caption>
      </div>
      <p className="mt-1 break-all text-xs text-muted-foreground">
        {c.method === 'kofi' ? t('mobile.support.koFiClaim') : c.chain ? `${t('mobile.support.crypto')} (${c.chain})` : t('mobile.support.crypto')} {c.amountText ? `· ${c.amountText}` : ''}
        {c.reference ? ` · ${c.reference}` : ''}
      </p>
    </div>
  )
}

/** components/discord-role-claim.tsx, as rows: the role is on the Kryoto Fluxer, and Fluxer has to be linked in the browser. */
function FluxerRole({ linked }: { linked: string | null }) {
  const t = useT()
  return (
    <div className={`kryo-radius grid gap-3 border p-4 ${linked ? 'border-border bg-card' : 'border-primary/60 bg-primary/5'}`}>
      <div>
        <p className="text-xs font-bold uppercase tracking-wider text-foreground">{linked ? t('mobile.support.fluxerRole') : t('mobile.support.yourSupporterRoleIsWaiting')}</p>
        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
          {linked ? t('mobile.support.fluxerJoin', { name: linked }) : t('mobile.support.linkYourFluxerAccountAnd')}
        </p>
        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{t('mobile.support.theRoleArrivesAsYou')}</p>
      </div>
      {linked ? null : <LinkOut label={t('shell.sites.fluxerLink')} url={`${API}/api/auth/fluxer?next=${encodeURIComponent('/settings#donations')}`} />}
      <LinkOut label={t('mobile.notify.joinTheKryotoFluxer')} url={FLUXER_INVITE_URL} />
    </div>
  )
}

function ClaimForm({ credited, onSent }: { credited: { leaderboardOptOut: boolean; showAmount: boolean } | null; onSent: (claim: DonationClaim) => void }) {
  const t = useT()
  const { token, toast, fail } = useApp()
  const [method, setMethod] = useState<DonationMethod>('crypto')
  const [chain, setChain] = useState<DonationChain>('monero')
  const [reference, setReference] = useState('')
  const [txKey, setTxKey] = useState('')
  const [amountText, setAmountText] = useState('')
  const [proofUrl, setProofUrl] = useState('')
  const [proofOpen, setProofOpen] = useState(false)
  const [pasteLink, setPasteLink] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [optOut, setOptOut] = useState(false)
  const [showAmount, setShowAmount] = useState(false)
  const [status, setStatus] = useState<{ msg: string; ok: boolean } | null>(null)

  const upload = async (picked: File) => {
    if (!token) return
    if (picked.size > MAX_PROOF_BYTES) {
      setStatus({ msg: t('mobile.support.screenshotMustBeUnder8mb'), ok: false })
      return
    }
    setUploading(true)
    setStatus(null)
    try {
      setProofUrl(await uploadImage(token, picked, 'donation_proof', false))
    } catch (e) {
      setStatus({ msg: fail(e) || t('mobile.support.couldNotUploadTheScreenshot'), ok: false })
    } finally {
      setUploading(false)
    }
  }

  const clearProof = () => setProofUrl('')

  const choose = async () => {
    const picked = await pickImage().catch(() => null)
    if (picked) await upload(picked)
  }

  const submit = async () => {
    setBusy(true)
    setStatus(null)
    try {
      const data = await acct<{ claim?: DonationClaim }>(token, '/api/account/donations', {
        method: 'POST',
        body: {
          method,
          chain: method === 'crypto' ? chain : undefined,
          reference,
          txKey: method === 'crypto' && chain === 'monero' ? txKey : undefined,
          amountText,
          proofUrl,
          message,
          leaderboardOptOut: credited ? credited.leaderboardOptOut : optOut,
          showAmount: credited ? credited.showAmount : showAmount,
        },
      })
      if (!data.claim) {
        setStatus({ msg: t('mobile.support.couldNotSendThat'), ok: false })
        return
      }
      setReference('')
      setTxKey('')
      clearProof()
      setMessage('')
      const note = data.claim.status === 'approved' ? t('mobile.support.foundItItIsOn') : t('mobile.support.sentStaffCheckItUsually')
      setStatus({ msg: note, ok: true })
      toast(note)
      onSent(data.claim)
    } catch (e) {
      setStatus({ msg: fail(e) || t('mobile.support.couldNotSendThat'), ok: false })
    } finally {
      setBusy(false)
    }
  }

  return (
    <form
      className="grid gap-3"
      onSubmit={(e) => {
        e.preventDefault()
        if (!busy && !uploading) void submit()
      }}
    >
      <Segmented<DonationMethod>
        label={t('mobile.support.howYouPaid')}
        value={method}
        onChange={setMethod}
        options={[
          { value: 'crypto', label: t('mobile.support.crypto') },
          { value: 'kofi', label: 'Ko-fi' },
        ]}
      />

      {method === 'crypto' ? (
        <>
          <FieldRow label={t('mobile.support.coin')}>
            <Dropdown<DonationChain> value={chain} label={t('mobile.support.coin')} className="w-full" options={DONATION_CHAINS.map((c) => ({ value: c, label: chainWord(t, c) }))} onChange={setChain} />
          </FieldRow>
          <FieldRow label={t('mobile.support.transactionId')} hint={t('mobile.support.whatYourWalletShows')}>
            <TextField value={reference} onChange={setReference} placeholder={t('mobile.support.transactionHash')} label={t('mobile.support.transactionId')} />
          </FieldRow>
          {chain === 'monero' ? (
            <FieldRow label={t('mobile.support.transactionKey')} hint={t('mobile.support.yourWalletShowsItFor')}>
              <TextField value={txKey} onChange={setTxKey} placeholder={t('mobile.support.optional')} label={t('mobile.support.transactionKey')} />
            </FieldRow>
          ) : null}
        </>
      ) : (
        <FieldRow label={t('mobile.support.koFiTransactionId')} hint={t('mobile.support.fromTheReceiptKoFi')}>
          <TextField value={reference} onChange={setReference} placeholder={t('mobile.support.transactionIdOrTheEmail')} label={t('mobile.support.koFiTransactionId')} />
        </FieldRow>
      )}

      <FieldRow label={t('mobile.support.amount')} hint={t('shell.previewReport.titleYours')}>
        <TextField value={amountText} onChange={setAmountText} placeholder={method === 'kofi' || !TICKER[chain] ? '$10' : `$10 (${TICKER[chain]})`} label={t('mobile.support.amount')} />
      </FieldRow>

      <FieldRow label={t('mobile.support.proof')} hint={method === 'crypto' ? t('mobile.support.aScreenshotOfTheSent') : t('mobile.support.optionalWithATransactionId')}>
        {pasteLink ? (
          <TextField value={proofUrl} onChange={setProofUrl} placeholder="https://..." type="url" inputMode="url" label={t('mobile.support.linkToYourProof')} />
        ) : proofUrl ? (
          <div className="kryo-radius flex items-center gap-3 border border-border bg-card p-2">
            <PictureThumb src={proofUrl} label={t('mobile.support.openYourProof')} onOpen={() => setProofOpen(true)} cells={false} retry={false} className="kryo-radius size-12 shrink-0 border border-border" fallback={<ImageOff className="size-4" aria-label={t('viewer.notLoaded')} />} />
            {proofOpen ? <PictureViewer pictures={[{ src: proofUrl, preview: proofUrl, alt: t('mobile.support.yourProof') }]} index={0} onClose={() => setProofOpen(false)} /> : null}
            <span className="min-w-0 grow truncate text-xs text-foreground">{t('mobile.support.screenshotAttached')}</span>
            <IconButton label={t('mobile.support.removeTheScreenshot')} onClick={clearProof}>
              <X aria-hidden className="size-4" />
            </IconButton>
          </div>
        ) : (
          <button
            type="button"
            disabled={uploading}
            onClick={() => void choose()}
            className="kryo-radius flex w-full items-center justify-center gap-2 border border-dashed border-border bg-secondary/20 p-4 text-xs text-muted-foreground"
          >
            {uploading ? <Busy className="size-4" /> : <Upload aria-hidden className="size-4" />}
            {uploading ? t('game.saves.uploading') : t('mobile.support.uploadAScreenshot')}
          </button>
        )}
        <button type="button" onClick={() => setPasteLink((v) => !v)} className="w-fit text-[11px] text-muted-foreground underline underline-offset-2">
          {pasteLink ? t('mobile.support.uploadAnImageInstead') : t('mobile.support.pasteALinkInstead')}
        </button>
      </FieldRow>

      <FieldRow label={t('mobile.support.anythingElse')} hint={t('mobile.support.optional')}>
        <RichField rows={2} value={message} onChange={setMessage} max={MESSAGE_MAX} placeholder={t('mobile.support.aNoteForStaff')} label={t('mobile.support.aNoteForStaff')} />
      </FieldRow>

      {credited ? null : (
        <div className="grid gap-3">
          <Check checked={!optOut} onChange={(on) => setOptOut(!on)} label={t('mobile.support.showMyNameOnThe2')} />
          <Check checked={showAmount} disabled={optOut} onChange={setShowAmount} label={<span className="text-muted-foreground">{t('mobile.support.showTheAmountToo')}</span>} />
        </div>
      )}

      <Status msg={status?.msg} ok={status?.ok} />
      <div>
        <Button variant="primary" type="submit" disabled={busy || uploading}>
          {busy ? <Busy className="size-3.5" /> : null}
          {t('mobile.support.sendClaim')}
        </Button>
      </div>
    </form>
  )
}

/* ── Achievements (components/auth/cloud-achievements-section.tsx) ── */

type SavedGame = { appid: string; slug: string | null; title: string; count: number; lastUnlockedAt: number | null; savedAt: number }

function AchievementsPanel() {
  const t = useT()
  const { token, push, fail } = useApp()
  const [games, setGames] = useState<SavedGame[]>([])
  const [perk, setPerk] = useState<boolean | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState<string | null>(null)
  const [confirmAll, setConfirmAll] = useState(false)
  const [status, setStatus] = useState<{ msg: string; ok: boolean } | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const data = await acct<{ perk: boolean; games?: SavedGame[] }>(token, '/api/achievements/cloud')
      setPerk(data.perk)
      setGames(data.games ?? [])
    } catch (e) {
      setStatus({ msg: fail(e), ok: false })
    } finally {
      setLoading(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token])

  useEffect(() => {
    void load()
  }, [load])

  /** Remove at once; put the rows back if the server refuses. `null` removes every game's. */
  const remove = async (appid: string | null) => {
    const snapshot = games
    setBusy(appid ?? 'all')
    setConfirmAll(false)
    setStatus(null)
    setGames((prev) => (appid === null ? [] : prev.filter((g) => g.appid !== appid)))
    try {
      await acct(token, '/api/achievements/cloud', { method: 'DELETE', body: appid === null ? { all: true } : { appid } })
      setStatus({ msg: appid === null ? t('mobile.support.removedEverySavedAchievement') : t('friends.page.removed'), ok: true })
    } catch (e) {
      setGames(snapshot)
      setStatus({ msg: fail(e) || t('mobile.support.couldNotRemoveThem'), ok: false })
    } finally {
      setBusy(null)
    }
  }

  const total = games.reduce((n, g) => n + g.count, 0)

  return (
    <Panel title={t('settings.overlayNotices.kind.achievement')}>
      <p className="text-xs leading-relaxed text-muted-foreground">
        {perk === false
          ? t('mobile.support.supportersKeepEveryAchievementThey')
          : t('mobile.support.kryotoDesktopSavesEachAchievement')}
      </p>
      {perk === false ? <LinkOut label={t('settings.cloud.becomeASupporter')} url={`${API}/perks`} /> : null}

      {loading ? (
        <p className="flex items-center gap-2 text-xs text-muted-foreground">
          <Busy className="size-3.5" /> {t('chat.setup.loading')}
        </p>
      ) : games.length ? (
        <>
          <div className="flex items-center justify-between gap-3 text-xs">
            <span className="text-muted-foreground">
              {t('mobile.support.achievementsTotal', { count: total, games: games.length })}
            </span>
            <Button variant="danger" size="sm" disabled={busy !== null} onClick={() => (confirmAll ? void remove(null) : setConfirmAll(true))} onBlur={() => setConfirmAll(false)}>
              {busy === 'all' ? '...' : confirmAll ? t('mobile.support.pressAgainToRemoveAll') : t('mobile.support.removeAll')}
            </Button>
          </div>
          <ul className="kryo-radius divide-y divide-border overflow-hidden border border-border">
            {games.map((g) => (
              <li key={g.appid} className="flex items-center justify-between gap-3 p-3 text-xs">
                <div className="flex min-w-0 items-center gap-3">
                  <Trophy className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                  <div className="min-w-0">
                    {g.slug ? (
                      <button type="button" onClick={() => push({ kind: 'game', slug: g.slug as string })} className="text-start text-foreground underline-offset-2 hover:underline">
                        {g.title}
                      </button>
                    ) : (
                      <p className="text-foreground">{g.title}</p>
                    )}
                    <p className="mt-1 text-muted-foreground">
                      {t('mobile.support.savedCount', { count: g.count })}
                      {g.lastUnlockedAt ? ` · ${t('mobile.support.lastUnlocked', { day: new Date(g.lastUnlockedAt * 1000).toLocaleDateString() })}` : ''}
                    </p>
                  </div>
                </div>
                <Button size="sm" variant="danger" disabled={busy !== null} aria-label={t('mobile.support.removeTitleSSavedAchievements', { title: g.title })} onClick={() => void remove(g.appid)}>
                  {busy === g.appid ? '...' : t('chat.security.remove')}
                </Button>
              </li>
            ))}
          </ul>
        </>
      ) : perk ? (
        <p className="text-xs text-muted-foreground">{t('mobile.support.nothingSavedYetPlayA')}</p>
      ) : null}
      <Status msg={status?.msg} ok={status?.ok} />
    </Panel>
  )
}
