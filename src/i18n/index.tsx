import { Fragment, type ReactNode } from 'react'
import type { Part, Translator, Vars } from './core'
import { useI18n } from '@/mobile/i18n'

export { I18nProvider, useI18n, useLanguage, pickPhoneLanguage } from '@/mobile/i18n'
export type { AccountLanguage, I18nValue } from '@/mobile/i18n'

export function useT(): Translator['t'] {
  return useI18n().t
}

type Tags = Record<string, (children: ReactNode) => ReactNode>

function draw(parts: Part[], tags: Tags): ReactNode[] {
  return parts.map((part, i) => {
    if (typeof part === 'string') return <Fragment key={i}>{part}</Fragment>
    const children = draw(part.children, tags)
    const render = tags[part.tag]
    return <Fragment key={i}>{render ? render(children) : children}</Fragment>
  })
}

export function T({ k, vars, tags = {} }: { k: string; vars?: Vars; tags?: Tags }) {
  const { parts } = useI18n()
  return <>{draw(parts(k, vars), tags)}</>
}
