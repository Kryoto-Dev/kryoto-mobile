import { useEffect, useState } from 'react'
import { Button } from '@/ui'
import { API } from '@/mobile/auth'
import { useApp } from '@/mobile/context'
import { acct } from '@/mobile/account/api'
import { FieldRow, LinkOut, Panel, Status, TextField, ToggleRow } from '@/mobile/account/forms'
import { T, useT } from '@/i18n'

type Msg = { msg: string; ok: boolean } | null

/** Settings > Account: the email on file, the die, and the linked Fluxer and Discord. Copy from kryo.to settings-client.tsx (EmailSection, DieSection, ConnectionsSection). */
export function AccountTab() {
  const t = useT()
  const { token, me, reloadMe, toast, fail } = useApp()

  const email = me?.email ?? ''
  const verified = Boolean(me?.emailVerifiedAt)
  const hasPassword = me?.hasPassword === true
  const [value, setValue] = useState(email)
  const [password, setPassword] = useState('')
  const [emailStatus, setEmailStatus] = useState<Msg>(null)
  const [emailBusy, setEmailBusy] = useState(false)
  useEffect(() => setValue(email), [email])

  const dieSaved = me?.diePersonalised === true
  const [die, setDie] = useState(dieSaved)
  const [dieBusy, setDieBusy] = useState(false)
  useEffect(() => setDie(dieSaved), [dieSaved])

  async function saveEmail() {
    setEmailBusy(true)
    setEmailStatus(null)
    try {
      await acct(token, '/api/account/email', { method: 'POST', body: hasPassword ? { email: value.trim(), currentPassword: password } : { email: value.trim() } })
      setPassword('')
      setEmailStatus({ msg: t('mobile.account.emailUpdatedCheckYourInbox'), ok: true })
      await reloadMe()
    } catch (e) {
      setEmailStatus({ msg: fail(e), ok: false })
    } finally {
      setEmailBusy(false)
    }
  }

  async function resend() {
    setEmailBusy(true)
    setEmailStatus(null)
    try {
      await acct(token, '/api/auth/verify-email/resend', { method: 'POST' })
      setEmailStatus({ msg: t('mobile.account.verificationEmailSent'), ok: true })
    } catch (e) {
      setEmailStatus({ msg: fail(e), ok: false })
    } finally {
      setEmailBusy(false)
    }
  }

  async function changeDie(next: boolean) {
    setDie(next)
    setDieBusy(true)
    try {
      await acct(token, '/api/account/die', { method: 'PATCH', body: { personalised: next } })
      toast(next ? t('mobile.account.theDieWillUseWhat') : t('mobile.account.theDieIsBackTo'))
      await reloadMe()
    } catch (e) {
      fail(e)
      setDie(!next)
      toast(t('mobile.account.couldNotSaveThatTry'))
    } finally {
      setDieBusy(false)
    }
  }

  return (
    <>
      <Panel title={t('mobile.notify.email')}>
        <FieldRow label={t('mobile.notify.email')} hint={email ? (verified ? t('mobile.account.verified') : t('mobile.account.notVerified')) : t('mobile.account.noEmailOnThisAccount')}>
          <TextField type="email" inputMode="email" autoComplete="email" value={value} onChange={setValue} disabled={emailBusy} label={t('mobile.notify.email')} />
        </FieldRow>
        {/* The email can reset the password, so kryo.to asks for the password to change it. */}
        {hasPassword ? (
          <FieldRow label={t('mobile.security.currentPassword')}>
            <TextField type="password" autoComplete="current-password" value={password} onChange={setPassword} disabled={emailBusy} label={t('mobile.security.currentPassword')} />
          </FieldRow>
        ) : null}
        <Status msg={emailStatus?.msg} ok={emailStatus?.ok} />
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="primary" disabled={emailBusy || !value.trim() || value.trim() === email || (hasPassword && !password)} onClick={() => void saveEmail()}>
            {emailBusy ? t('chat.setup.working') : t('mobile.account.updateEmail')}
          </Button>
          {email && !verified ? (
            <Button variant="ghost" disabled={emailBusy} onClick={() => void resend()}>
              {t('mobile.account.resendVerification')}
            </Button>
          ) : null}
        </div>
      </Panel>

      <Panel title={t('mobile.account.theDie')}>
        <p className="text-xs leading-relaxed text-muted-foreground">
          {t('mobile.account.onKryoToTheDie')}
        </p>
        <ToggleRow
          label={t('mobile.account.letTheDieLearnWhat')}
          hint={t('mobile.account.yourLibraryTheStatusYou')}
          checked={die}
          disabled={dieBusy}
          onChange={(v) => void changeDie(v)}
        />
        <p className="text-[11px] leading-relaxed text-muted-foreground">
          {t('mobile.account.aLanguageModelRunBy')}
        </p>
        <p className="text-[11px] leading-relaxed text-muted-foreground">
          {t('mobile.account.dieKept')}{' '}
          <T k="mobile.account.dieCounts" tags={{ b: (c) => <strong className="font-semibold text-foreground">{c}</strong> }} />
        </p>
      </Panel>

      <Panel title={t('shell.sites.chatFluxer')}>
        <p className="text-xs leading-relaxed text-muted-foreground">
          {me?.fluxerName ? t('mobile.account.linkedTo', { name: me.fluxerName }) : t('mobile.account.linkFluxerWhy')} {t('mobile.account.linkingWhere')}
        </p>
        <LinkOut label={me?.fluxerName ? t('mobile.account.linkAgainWithFluxer') : t('shell.sites.fluxerLink')} url={`${API}/api/auth/fluxer?next=/settings`} />
      </Panel>

      <Panel title="Discord">
        <p className="text-xs leading-relaxed text-muted-foreground">
          {me?.discordName ? t('mobile.account.linkedTo', { name: me.discordName }) : t('mobile.account.linkDiscordWhy')} {t('mobile.account.linkingWhere')}
        </p>
        <LinkOut label={me?.discordName ? t('mobile.account.linkAgainWithDiscord') : t('mobile.account.linkDiscord')} url={`${API}/api/auth/discord?next=/settings`} />
      </Panel>
    </>
  )
}
