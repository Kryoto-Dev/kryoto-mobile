import { Component, type ReactNode } from 'react'
import { useT } from '@/i18n'
import { Notice } from '@/mobile/parts'
import { Button } from '@/ui'

/**
 * Keeps one broken screen to itself: an answer the app cannot read used to
 * leave the whole app blank. A tab or page inside one shows what happened,
 * with Try again (draws it anew) and Back; the tab bar and the rest carry on.
 */
export class Boundary extends Component<{ children: ReactNode; onBack?: () => void; onRetry?: () => void; quiet?: boolean }, { broken: boolean }> {
  override state = { broken: false }
  static getDerivedStateFromError() {
    return { broken: true }
  }
  override render() {
    if (!this.state.broken) return this.props.children
    if (this.props.quiet) return null
    return <Broken onBack={this.props.onBack} onRetry={this.props.onRetry ?? (() => this.setState({ broken: false }))} />
  }
}

function Broken({ onBack, onRetry }: { onBack?: () => void; onRetry: () => void }) {
  const t = useT()
  return (
    <div className="pt-[calc(var(--sat)+6rem)]">
      <Notice title={t('common.errorTitle')} body={t('common.errorBody')}>
        <Button variant="primary" onClick={onRetry}>
          {t('common.tryAgain')}
        </Button>
        {onBack ? <Button onClick={onBack}>{t('boot.back')}</Button> : null}
      </Notice>
    </div>
  )
}
