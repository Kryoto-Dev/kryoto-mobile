import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { createTranslator, type Catalog, type Translator } from '@/i18n/core'
import { DEFAULT_LANGUAGE, PSEUDO, languageInfo, matchAcceptLanguage } from '@/i18n/languages'
import { API, type Me } from '@/mobile/auth'
import { request } from '@/mobile/net'

/*
 * Kryoto Mobile in other languages (kryo.to docs/languages.md). The catalogue,
 * the message format and the language list are kryo.to's, copied into
 * src/i18n by its `pnpm sync:i18n`; never edit them here.
 *
 * The phone has no choice of its own: it follows the language on the K//
 * account (Settings > Appearance > Language here, Settings on kryo.to and in
 * Kryoto Desktop), and "Use this device's language" (the account's 'auto')
 * takes the phone's own language when staff opened it. With the account's
 * `languages` flag off, or signed out, everything is English.
 */

const english = import.meta.glob<Catalog>('../i18n/messages/en/*.json', { eager: true, import: 'default' })
const ENGLISH: Catalog = Object.assign({}, ...Object.values(english))
const reviewed = import.meta.glob<Catalog>('../i18n/messages/*.json', { eager: true, import: 'default' })
const FILES: Record<string, Catalog> = Object.fromEntries(Object.entries(reviewed).map(([path, catalog]) => [path.replace(/^.*\/(.+)\.json$/, '$1'), catalog]))

// Machine translations (kryo.to's messages/apps/drafts), one chunk per language,
// loaded only for a language kryo.to shows machine translated: works offline.
const DRAFTS = import.meta.glob<Catalog>('../i18n/messages/drafts/*.json', { import: 'default' })
const draftOf = (lang: string) => DRAFTS[`../i18n/messages/drafts/${lang}.json`]

const ACCOUNT = 'kryoto.language.account'
const OFFERED = 'kryoto.language.offered'
const MACHINE = 'kryoto.language.machine'
const WORDS = 'kryoto.language.words.'

function readStored(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}
function keep(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key)
    else localStorage.setItem(key, value)
  } catch {
    /* this run only */
  }
}
function readJson<T>(key: string): T | null {
  try {
    return JSON.parse(readStored(key) ?? 'null') as T | null
  } catch {
    return null
  }
}

/** The account's setting: 'auto' (each device's own language) or a language code. */
export type AccountLanguage = string

/** The language to draw the phone in. Pure: flag off is English; 'auto' is the phone's language when open; a code is that language. */
export function pickPhoneLanguage(enabled: boolean, account: AccountLanguage, deviceLanguages: readonly string[], offered: readonly string[]): string {
  if (!enabled) return DEFAULT_LANGUAGE
  if (account === 'auto') return matchAcceptLanguage(deviceLanguages.join(','), offered) ?? DEFAULT_LANGUAGE
  return languageInfo(account)?.code ?? DEFAULT_LANGUAGE
}

export type I18nValue = Translator & {
  enabled: boolean
  /** The account's setting ('auto' or a code). */
  account: AccountLanguage
  offered: string[]
  /** The offered languages shown machine translated (labelled, with a way to improve them). */
  machine: string[]
  /** After a save to the account: draw in it at once. */
  setAccount: (next: AccountLanguage) => void
}

const ENGLISH_T = createTranslator(DEFAULT_LANGUAGE, null, ENGLISH)
const I18n = createContext<I18nValue>({ ...ENGLISH_T, enabled: false, account: 'auto', offered: [DEFAULT_LANGUAGE], machine: [], setAccount: () => {} })

/** The phone's language, for App to draw with and to hand down through <I18nProvider>. */
export function useLanguage(token: string | null, me: Me | null): I18nValue {
  const enabled = Boolean(token && me?.features?.languages)
  const [account, setAccountState] = useState<AccountLanguage>(() => readStored(ACCOUNT) ?? 'auto')
  const [offered, setOffered] = useState<string[]>(() => readJson<string[]>(OFFERED) ?? [DEFAULT_LANGUAGE])
  const [machine, setMachine] = useState<string[]>(() => readJson<string[]>(MACHINE) ?? [])

  // The account's choice, read again whenever the account does.
  useEffect(() => {
    if (!enabled || !token) return
    let live = true
    request<{ preferences?: { language?: string | null } }>(`${API}/api/account/ui-preferences`, { token })
      .then((r) => {
        const lang = r.json.preferences?.language
        const next = lang && (lang === 'auto' || languageInfo(lang)) ? lang : 'auto'
        if (!live) return
        setAccountState(next)
        keep(ACCOUNT, next)
      })
      .catch(() => {})
    return () => {
      live = false
    }
  }, [enabled, token, me])

  const deviceLanguages = typeof navigator === 'undefined' ? [] : navigator.languages?.length ? navigator.languages : [navigator.language]
  const language = pickPhoneLanguage(enabled, account, deviceLanguages, offered)

  // Approved words from kryo.to on top of the shipped files, kept for offline.
  const [words, setWords] = useState<Catalog | null>(() => readJson<Catalog>(WORDS + language))
  useEffect(() => {
    if (!enabled) return
    setWords(language === DEFAULT_LANGUAGE ? null : readJson<Catalog>(WORDS + language))
    let live = true
    const lang = language === PSEUDO.code ? DEFAULT_LANGUAGE : language
    request<{ messages?: Catalog; offered?: string[]; machine?: string[] }>(`${API}/api/i18n/apps/${encodeURIComponent(lang)}`)
      .then(({ json }) => {
        if (!live) return
        if (Array.isArray(json.offered)) {
          setOffered(json.offered)
          keep(OFFERED, JSON.stringify(json.offered))
        }
        if (Array.isArray(json.machine)) {
          setMachine(json.machine)
          keep(MACHINE, JSON.stringify(json.machine))
        }
        if (lang !== DEFAULT_LANGUAGE && json.messages) {
          setWords(json.messages)
          keep(WORDS + lang, JSON.stringify(json.messages))
        }
      })
      .catch(() => {})
    return () => {
      live = false
    }
  }, [language, enabled])

  useEffect(() => {
    document.documentElement.lang = language
    document.documentElement.dir = languageInfo(language)?.dir ?? 'ltr'
  }, [language])

  const setAccount = useCallback((next: AccountLanguage) => {
    keep(ACCOUNT, next)
    setAccountState(next)
  }, [])

  const [draft, setDraft] = useState<{ lang: string; messages: Catalog } | null>(null)
  const isMachine = enabled && machine.includes(language)
  useEffect(() => {
    const load = isMachine ? draftOf(language) : undefined
    if (!load) return
    let live = true
    void load()
      .then((messages) => {
        if (live) setDraft({ lang: language, messages })
      })
      .catch(() => {})
    return () => {
      live = false
    }
  }, [isMachine, language])

  return useMemo<I18nValue>(() => {
    const machineWords = isMachine && draft?.lang === language ? draft.messages : {}
    const translator = language === DEFAULT_LANGUAGE ? ENGLISH_T : createTranslator(language, { ...machineWords, ...(FILES[language] ?? {}), ...(words ?? {}) }, ENGLISH)
    return { ...translator, enabled, account, offered, machine, setAccount }
  }, [language, words, enabled, account, offered, machine, setAccount, isMachine, draft])
}

export const I18nProvider = I18n.Provider

export function useI18n(): I18nValue {
  return useContext(I18n)
}
