import type { Translator, Vars } from '@/i18n/core'

/** Words of the app's own: a message key, and what fills it. */
export type Said = { key: string; vars?: Vars }

/** A failure the app words itself: thrown anywhere, drawn with `wordsOf` in the language of the screen it reaches. */
export class Fault extends Error {
  readonly said: Said
  constructor(key: string, vars?: Vars) {
    super(key)
    this.said = { key, vars }
  }
}

/** What a failure says: the app's own words in its language, else the sentence it came with (kryo.to's, the PC's). */
export function wordsOf(t: Translator['t'], e: unknown): string {
  if (!(e instanceof Error)) return String(e)
  const said = (e as { said?: Said }).said
  return said ? t(said.key, said.vars) : e.message
}
