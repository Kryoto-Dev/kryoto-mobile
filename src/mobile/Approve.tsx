import { ProfileLink, TeamName } from '@/mobile/identity'
import { useEffect, useState } from 'react'
import { MonitorSmartphone } from '@/ui/pixel-icons'
import { Button, Caption } from '@/ui'
import { answerSignIn, groupCode, lookupSignIn, type PendingSignIn } from '@/mobile/auth'
import { useApp } from '@/mobile/context'
import { Block, Busy, Note, Notice, PageHeader } from '@/mobile/parts'
import { T, useT } from '@/i18n'

type State = { kind: 'loading' } | { kind: 'found'; request: PendingSignIn } | { kind: 'error'; message: string } | { kind: 'done'; decision: 'approve' | 'deny' }

/**
 * Approving a sign-in from this phone: the code from a kryo.to QR (the site's
 * "Sign in with your phone", or another device's sign-in screen).
 *
 * Like kryo.to's /link page, it shows what is asking before anything is
 * approved, and refusing is as easy as approving: the attack on a device
 * sign-in is getting somebody to approve a code that is not theirs.
 */
export function ApprovePage({ code }: { code: string }) {
  const t = useT()
  const { token, me, back, fail } = useApp()
  const [state, setState] = useState<State>({ kind: 'loading' })
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!token) return
    let current = true
    lookupSignIn(token, code)
      .then((request) => current && setState({ kind: 'found', request }))
      .catch((e: unknown) => current && setState({ kind: 'error', message: fail(e) }))
    return () => {
      current = false
    }
  }, [token, code, fail])

  const decide = async (decision: 'approve' | 'deny') => {
    if (!token || busy) return
    setBusy(true)
    try {
      await answerSignIn(token, code, decision)
      setState({ kind: 'done', decision })
    } catch (e) {
      setState({ kind: 'error', message: fail(e) })
    } finally {
      setBusy(false)
    }
  }

  const name = me ? me.displayName || me.username : t('mobile.approve.yourAccount')
  return (
    <div className="flex min-h-full flex-col">
      <PageHeader title={t('mobile.approve.title')} onBack={back} />
      <div className="grid gap-4 px-4 py-6">
        {state.kind === 'loading' ? (
          <Busy label={t('mobile.approve.loading')} />
        ) : state.kind === 'error' ? (
          <Notice title={t('mobile.approve.errorTitle')} body={state.message}>
            <Button onClick={back}>{t('mobile.approve.back')}</Button>
          </Notice>
        ) : state.kind === 'done' ? (
          <Notice
            title={state.decision === 'approve' ? t('mobile.approve.approvedTitle') : t('mobile.approve.refusedTitle')}
            body={state.decision === 'approve' ? t('mobile.approve.approvedBody') : t('mobile.approve.refusedBody')}
          >
            <Button variant="primary" onClick={back}>
              {t('mobile.approve.done')}
            </Button>
          </Notice>
        ) : (
          <>
            <Block>
              <div className="flex items-center gap-3">
                <MonitorSmartphone className="size-6 shrink-0 text-primary" />
                <div className="grid min-w-0 gap-0.5">
                  <span className="truncate text-sm font-bold text-foreground">{state.request.clientLabel}</span>
                  {state.request.deviceName ? <Caption className="truncate normal-case tracking-normal">{state.request.deviceName}</Caption> : null}
                </div>
              </div>
              <dl className="grid gap-1.5 text-xs">
                <Row label={t('mobile.approve.code')} value={groupCode(code)} />
                {state.request.requestIp ? <Row label={t('mobile.approve.askedFrom')} value={state.request.requestIp} /> : null}
                <Row label={t('mobile.approve.askedAt')} value={new Date(state.request.createdAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })} />
              </dl>
            </Block>
            <Note>
              <T
                k="mobile.approve.warning"
                vars={{ name }}
                tags={{
                  account: (c) => (
                    <ProfileLink username={me?.username} className="font-bold text-foreground">
                      <TeamName username={me?.username}>{c}</TeamName>
                    </ProfileLink>
                  ),
                }}
              />
            </Note>
            <div className="grid grid-cols-2 gap-2">
              <Button size="lg" variant="danger" disabled={busy} onClick={() => void decide('deny')}>
                {t('mobile.approve.refuse')}
              </Button>
              <Button size="lg" disabled={busy} onClick={() => void decide('approve')}>
                {t('mobile.approve.approve')}
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="truncate font-bold text-foreground">{value}</dd>
    </div>
  )
}
