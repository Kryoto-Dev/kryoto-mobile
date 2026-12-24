import { useCallback, useEffect, useState } from 'react'
import { AlertTriangle, Monitor, Terminal, Trash2 } from '@/ui/pixel-icons'
import { Busy, Button, Caption, IconButton, Modal } from '@/ui'
import { API } from '@/mobile/auth'
import { useApp } from '@/mobile/context'
import { acct } from '@/mobile/account/api'
import { FieldRow, LinkOut, Panel, Status, TextField } from '@/mobile/account/forms'
import { T, useT } from '@/i18n'
import { useAgo } from '@/mobile/format'

/** The Security tab: password, recovery code, signed-in devices, Forge remote and account deletion. */
export function SecurityTab() {
  const t = useT()
  const { me, token } = useApp()
  if (!token || !me) return null
  const hasPassword = me.hasPassword === true
  const hasEmail = Boolean(me.email)
  return (
    <div className="grid gap-5">
      <PasswordPanel hasPassword={hasPassword} hasEmail={hasEmail} username={me.username} />
      <Panel title={t('mobile.security.twoStepSignIn')}>
        <p className="text-xs leading-relaxed text-muted-foreground">
          {t(me.twoFactor?.enabled ? 'mobile.security.twoStepOn' : 'mobile.security.twoStepOff')} {t('mobile.security.twoStepWhere')}
        </p>
        <LinkOut label={me.twoFactor?.enabled ? t('mobile.security.twoStepSignInOn') : t('mobile.security.setUpTwoStepSign')} url={`${API}/settings#two-factor`} />
      </Panel>
      <RecoveryPanel hasPassword={hasPassword} />
      <SessionsPanel />
      <ForgeRemotePanel />
      <DangerPanel hasPassword={hasPassword} hasEmail={hasEmail} />
    </div>
  )
}

/* ── Password (components/auth/settings-client.tsx PasswordSection) ── */

function PasswordPanel({ hasPassword, hasEmail, username }: { hasPassword: boolean; hasEmail: boolean; username: string }) {
  const t = useT()
  const { token, reloadMe, fail } = useApp()
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [status, setStatus] = useState<{ msg: string; ok: boolean } | null>(null)
  const [busy, setBusy] = useState(false)

  const save = async () => {
    setBusy(true)
    setStatus(null)
    try {
      await acct(token, '/api/account/password', { method: 'POST', body: hasPassword ? { currentPassword: current, newPassword: next } : { newPassword: next } })
      setStatus({ msg: hasPassword ? t('mobile.security.passwordChangedOtherSessionsSigned') : t('mobile.security.passwordSetYouCanSign'), ok: true })
      setCurrent('')
      setNext('')
      await reloadMe()
    } catch (e) {
      setStatus({ msg: fail(e) || t('mobile.security.changeFailed'), ok: false })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Panel title={hasPassword ? t('mobile.security.password') : t('mobile.security.setAPassword')}>
      {!hasPassword ? (
        <p className="text-xs leading-relaxed text-muted-foreground">
          <T k={hasEmail ? 'mobile.security.discordOnlyWithEmail' : 'mobile.security.discordOnly'} vars={{ username }} tags={{ b: (c) => <span className="text-foreground">{c}</span> }} />
        </p>
      ) : null}
      <form
        className="grid gap-3"
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
      >
        {hasPassword ? (
          <FieldRow label={t('mobile.security.currentPassword')}>
            <TextField type="password" autoComplete="current-password" value={current} onChange={setCurrent} label={t('mobile.security.currentPassword')} />
          </FieldRow>
        ) : null}
        <FieldRow label={t('mobile.security.newPassword')} hint={t('mobile.security.atLeast8Characters')}>
          <TextField type="password" autoComplete="new-password" value={next} onChange={setNext} label={t('mobile.security.newPassword')} />
        </FieldRow>
        <Status msg={status?.msg} ok={status?.ok} />
        <div>
          <Button variant="primary" type="submit" disabled={busy || !next || (hasPassword && !current)}>
            {busy ? t('mobile.remote.saving') : hasPassword ? t('mobile.security.changePassword') : t('mobile.security.setPassword')}
          </Button>
        </div>
      </form>
    </Panel>
  )
}

/* ── Recovery code (RecoverySection) ── */

type RecoveryState = { hasCode: boolean; setAt: string | null; lastUsedAt: string | null }

function RecoveryPanel({ hasPassword }: { hasPassword: boolean }) {
  const t = useT()
  const { token, toast, fail } = useApp()
  const [state, setState] = useState<RecoveryState | null>(null)
  const [password, setPassword] = useState('')
  const [code, setCode] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    acct<RecoveryState>(token, '/api/account/recovery')
      .then((s) => alive && setState(s))
      .catch((e) => alive && setStatus(fail(e)))
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token])

  const generate = async () => {
    setBusy(true)
    setStatus(null)
    try {
      const data = await acct<{ recoveryCode: string }>(token, '/api/account/recovery', { method: 'POST', body: { password } })
      setCode(data.recoveryCode)
      setPassword('')
      setState({ hasCode: true, setAt: new Date().toISOString(), lastUsedAt: null })
      toast(t('mobile.security.newCodeTheOldOne'))
    } catch (e) {
      setStatus(fail(e) || t('mobile.security.couldNotGenerateACode'))
    } finally {
      setBusy(false)
    }
  }

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      toast(t('mobile.security.recoveryCodeCopied'))
    } catch {
      toast(t('mobile.security.couldNotCopySelectThe'))
    }
  }

  return (
    <Panel title={t('chat.setup.recoveryCode')}>
      <p className="text-xs leading-relaxed text-muted-foreground">{t('mobile.security.aOneTimeWayBack')}</p>

      {state?.lastUsedAt ? (
        <p className="kryo-radius border border-border px-3 py-2 text-xs text-foreground">
          {t('mobile.security.recoveryUsed', { day: state.lastUsedAt.slice(0, 10) })}
        </p>
      ) : null}

      {code ? (
        <div className="kryo-radius border border-primary bg-primary/5 p-4">
          <Caption className="text-primary">{t('mobile.security.shownOnce')}</Caption>
          <p className="mt-2 break-all font-mono text-base font-bold tracking-[0.1em] text-foreground select-text">{code}</p>
          <div className="mt-3">
            <Button size="sm" onClick={() => void copy(code)}>
              {t('mobile.security.copyIt')}
            </Button>
          </div>
          <p className="mt-3 text-xs leading-relaxed text-destructive">{t('mobile.security.saveItSomewhereYouWill')}</p>
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">
          {state === null
            ? status
              ? ''
              : t('chat.security.checking')
            : state.hasCode
              ? state.setAt
                ? t('mobile.security.codeSetSince', { day: state.setAt.slice(0, 10) })
                : t('mobile.security.codeSet')
              : t('mobile.security.noCodeIsSetOn')}
        </p>
      )}

      <form
        className="grid gap-3"
        onSubmit={(e) => {
          e.preventDefault()
          void generate()
        }}
      >
        {hasPassword ? (
          <FieldRow label={t('mobile.security.yourPassword')} hint={t('mobile.security.confirmsItIsYou')}>
            <TextField type="password" autoComplete="current-password" value={password} onChange={setPassword} label={t('mobile.security.yourPassword')} />
          </FieldRow>
        ) : null}
        <Status msg={status} />
        <div>
          <Button variant="primary" type="submit" disabled={busy || state === null || (hasPassword && !password)}>
            {busy ? t('chat.setup.working') : state?.hasCode ? t('mobile.security.replaceMyCode') : t('mobile.security.generateACode')}
          </Button>
        </div>
      </form>
    </Panel>
  )
}

/* ── Sessions (components/auth/sessions-section.tsx) ── */

type SessionInfo = {
  id: string
  deviceName: string | null
  lastIp: string | null
  lastUserAgent: string | null
  createdAt: string
  lastActiveAt: string
  current: boolean
}

function SessionsPanel() {
  const t = useT()
  const { token, fail } = useApp()
  const [sessions, setSessions] = useState<SessionInfo[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState<string | null>(null)
  const [status, setStatus] = useState<{ msg: string; ok: boolean } | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const data = await acct<{ sessions?: SessionInfo[] }>(token, '/api/auth/sessions')
      setSessions(data.sessions ?? [])
      setStatus(null)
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

  /** Drop the rows at once; put them back if the server refuses. */
  const mutate = async (key: string, apply: (prev: SessionInfo[]) => SessionInfo[], path: string, success: string | null, error: string) => {
    const snapshot = sessions
    setBusy(key)
    setStatus(null)
    setSessions(apply)
    try {
      await acct(token, path, { method: 'DELETE' })
      if (success) setStatus({ msg: success, ok: true })
    } catch (e) {
      setSessions(snapshot)
      setStatus({ msg: fail(e) || error, ok: false })
    } finally {
      setBusy(null)
    }
  }

  return (
    <Panel title={t('shell.settings.devices')}>
      <p className="text-xs leading-relaxed text-muted-foreground">{t('mobile.security.revokeAnySignedInBrowser')}</p>
      {loading ? (
        <p className="flex items-center gap-2 text-xs text-muted-foreground">
          <Busy className="size-3.5" /> {t('chat.setup.loading')}
        </p>
      ) : (
        <ul className="kryo-radius divide-y divide-border overflow-hidden border border-border">
          {sessions.map((s) => (
            <li key={s.id} className="flex items-center justify-between gap-3 p-3 text-xs">
              <div className="min-w-0">
                <p className="break-words text-foreground">
                  {s.deviceName || s.lastUserAgent || t('mobile.security.unknownDevice')}
                  {s.current ? <span className="kryo-pill ms-2 bg-primary px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-primary-foreground">{t('chat.security.thisDevice')}</span> : null}
                </p>
                <p className="mt-1 text-muted-foreground">
                  {s.lastIp ?? t('mobile.security.unknownIp')} · {t('mobile.security.active', { when: new Date(s.lastActiveAt).toLocaleString() })}
                </p>
              </div>
              {!s.current ? (
                <Button
                  size="sm"
                  variant="danger"
                  disabled={busy !== null}
                  onClick={() => mutate(s.id, (prev) => prev.filter((x) => x.id !== s.id), `/api/auth/sessions?id=${encodeURIComponent(s.id)}`, null, t('mobile.security.couldNotRevokeThatSession'))}
                >
                  {t('mobile.security.revoke')}
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {sessions.length > 1 ? (
        <div>
          <Button
            variant="danger"
            disabled={busy !== null}
            onClick={() => mutate('others', (prev) => prev.filter((x) => x.current), '/api/auth/sessions?scope=others', t('mobile.security.signedOutOfYourOther'), t('mobile.security.couldNotSignOutOther'))}
          >
            {t('mobile.security.signOutEverywhereElse')}
          </Button>
        </div>
      ) : null}
      <Status msg={status?.msg} ok={status?.ok} />
    </Panel>
  )
}

/* ── Forge remote (components/auth/forge-remote-section.tsx) ── */

type Agent = { agentId: string; name: string; kind: string; version: string; platform: string; lastSeenAt: string; online: boolean }

function ForgeRemotePanel() {
  const t = useT()
  const ago = useAgo()
  const { token, fail } = useApp()
  const [agents, setAgents] = useState<Agent[] | null>(null)
  const [hidden, setHidden] = useState(false)
  const [removing, setRemoving] = useState<string | null>(null)
  const [status, setStatus] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const data = await acct<{ agents?: Agent[] }>(token, '/api/forge/agents')
      setAgents(data.agents ?? [])
    } catch (e) {
      // A route that fails for this account (Forge agents off, 503) leaves the section out.
      fail(e)
      setHidden(true)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token])

  useEffect(() => {
    void load()
  }, [load])

  const forget = async (agentId: string) => {
    setRemoving(agentId)
    setStatus(null)
    try {
      await acct(token, `/api/forge/agents/${encodeURIComponent(agentId)}`, { method: 'DELETE' })
      await load()
    } catch (e) {
      setStatus(fail(e))
    } finally {
      setRemoving(null)
    }
  }

  if (hidden || agents === null) return null

  return (
    <Panel title={t('mobile.security.forgeRemote')}>
      <p className="text-xs leading-relaxed text-muted-foreground">
        {t('mobile.security.kryotoForgeReportsWhatIt')}
      </p>
      <LinkOut label={t('mobile.security.openTheRemote')} url={`${API}/remote?mode=forge`} />
      <Status msg={status} />
      {agents.length === 0 ? (
        <div className="kryo-radius border border-border bg-card px-3 py-3">
          <p className="text-xs font-bold text-foreground">{t('mobile.security.noMachinesYet')}</p>
          <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
            {t('mobile.security.openKryotoForgeOnThe')}
          </p>
        </div>
      ) : (
        <ul className="grid gap-2">
          {agents.map((a) => (
            <li key={a.agentId} className="kryo-radius flex items-center gap-3 border border-border bg-card px-3 py-2.5">
              <span className={`kryo-radius flex size-8 shrink-0 items-center justify-center border ${a.online ? 'border-primary/60 text-primary' : 'border-border text-muted-foreground'}`}>
                {a.kind === 'cli' ? <Terminal className="size-3.5" /> : <Monitor className="size-3.5" />}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-bold text-foreground">{a.name}</p>
                <p className="truncate text-[10px] text-muted-foreground">
                  {a.online ? t('mobile.security.onlineNow') : t('mobile.security.lastSeen', { when: ago(a.lastSeenAt) })}
                  {a.version ? ` · Forge ${a.version}` : ''}
                  {a.platform ? ` · ${a.platform}` : ''}
                </p>
              </div>
              <IconButton label={t('mobile.security.forgetName', { name: a.name })} disabled={removing === a.agentId} onClick={() => void forget(a.agentId)}>
                <Trash2 className="size-3.5" />
              </IconButton>
            </li>
          ))}
        </ul>
      )}
      {agents.length > 0 ? (
        <p className="text-[10px] leading-relaxed text-muted-foreground">{t('mobile.security.forgettingAMachineOnlyRemoves')}</p>
      ) : null}
    </Panel>
  )
}

/* ── Delete account (DangerSection) ── */

function DangerPanel({ hasPassword, hasEmail }: { hasPassword: boolean; hasEmail: boolean }) {
  const t = useT()
  const { token, toast, signOut, fail } = useApp()
  const [open, setOpen] = useState(false)
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState<string | null>(null)

  const close = () => {
    if (busy) return
    setOpen(false)
    setPassword('')
    setConfirm('')
    setStatus(null)
  }

  const destroy = async () => {
    setBusy(true)
    setStatus(null)
    try {
      await acct(token, '/api/account/delete', { method: 'POST', body: { password, confirm } })
      toast(t('mobile.security.yourAccountIsGone'))
      signOut()
    } catch (e) {
      setStatus(fail(e) || t('mobile.security.couldNotDeleteTheAccount'))
      setBusy(false)
    }
  }

  const ready = confirm.trim().toUpperCase() === 'DELETE' && (!hasPassword || password.length > 0)

  return (
    <Panel title={t('mobile.security.deleteAccount')}>
      <div className="kryo-radius flex gap-2.5 border border-destructive/40 bg-destructive/5 p-3 text-xs leading-relaxed text-foreground">
        <AlertTriangle className="mt-0.5 size-4 shrink-0 text-destructive" />
        <div className="grid gap-2">
          <p>
            {t(hasEmail ? 'mobile.security.deleteWarning' : 'mobile.security.deleteWarningNoEmail')}
          </p>
          <p className="text-muted-foreground">{t('mobile.security.requestsAndCommentsRemainThis')}</p>
        </div>
      </div>
      <div>
        <Button variant="danger" onClick={() => setOpen(true)}>
          {t('mobile.security.deleteMyAccount')}
        </Button>
      </div>

      {open ? (
        <Modal
          title={t('mobile.security.deleteAccount')}
          onClose={close}
          footer={
            <>
              <Button variant="ghost" disabled={busy} onClick={close}>
                {t('mobile.library.keepIt')}
              </Button>
              <Button variant="danger" disabled={busy || !ready} onClick={() => void destroy()}>
                {busy ? <Busy className="size-3" /> : null}
                {t('mobile.security.deleteMyAccount')}
              </Button>
            </>
          }
        >
          <form
            className="grid gap-3"
            onSubmit={(e) => {
              e.preventDefault()
              if (ready && !busy) void destroy()
            }}
          >
            {hasPassword ? (
              <FieldRow label={t('mobile.security.yourPassword')}>
                <TextField type="password" autoComplete="current-password" value={password} onChange={setPassword} label={t('mobile.security.yourPassword')} />
              </FieldRow>
            ) : null}
            <FieldRow label={t('mobile.security.typeDeleteToConfirm')}>
              <TextField value={confirm} onChange={setConfirm} placeholder="DELETE" label={t('mobile.security.typeDeleteToConfirm')} />
            </FieldRow>
            <Status msg={status} />
          </form>
        </Modal>
      ) : null}
    </Panel>
  )
}
