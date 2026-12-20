import type { ReactNode } from 'react'
import { useI18n } from '@/mobile/i18n'
import type { Part, Translator, Vars } from './core'

// The screens Kryoto Mobile shares with Kryoto Desktop (shared.json: friends
// and chat) ask `@/i18n` for their words, as they do on Desktop. Here that is
// the phone's own language (src/mobile/i18n.tsx), so this file only gives it
// Desktop's names. core.ts, languages.ts and messages/ beside it are copies of
// kryo.to's (`pnpm sync:i18n` there); this file is Mobile's own.

export { useI18n }

/** Just `t`. */
export function useT(): Translator['t'] {
  return useI18n().t
}

type Tags = Record<string, (children: ReactNode) => ReactNode>

function draw(parts: Part[], tags: Tags): ReactNode[] {
  return parts.map((part, i) => {
    if (typeof part === 'string') return <span key={i}>{part}</span>
    const children = draw(part.children, tags)
    const render = tags[part.tag]
    return <span key={i}>{render ? render(children) : children}</span>
  })
}

/** A message with marked pieces drawn as elements, the same as Desktop's `<T>`. */
export function T({ k, vars, tags = {} }: { k: string; vars?: Vars; tags?: Tags }) {
  const { parts } = useI18n()
  return <>{draw(parts(k, vars), tags)}</>
}
