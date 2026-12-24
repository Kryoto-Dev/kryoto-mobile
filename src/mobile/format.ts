import { useI18n } from '@/i18n'
import { intlLocale, type Translator } from '@/i18n/core'
import { DEFAULT_LANGUAGE } from '@/i18n/languages'

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

/** Whose way of writing a date: the app's language, and for English what the screen always used (the phone's own unless it names one). */
export const dateLocale = (language: string, english?: string) => (language === DEFAULT_LANGUAGE ? english : intlLocale(language))

/** `ago` in the app's language. */
export function useAgo(): (iso: string | null | undefined) => string {
  const { t, language } = useI18n()
  return (iso) => ago(t, language, iso)
}

/** "9 hours ago", "3 days ago", or the date for anything older than two months. */
function ago(t: Translator['t'], language: string, iso: string | null | undefined, now = Date.now()): string {
  const at = iso ? Date.parse(iso) : NaN
  if (!Number.isFinite(at)) return ''
  const ms = Math.max(0, now - at)
  const rtf = new Intl.RelativeTimeFormat(intlLocale(language), { numeric: 'auto' })
  if (ms < MINUTE) return t('library.ago.now')
  if (ms < HOUR) return rtf.format(-Math.floor(ms / MINUTE), 'minute')
  if (ms < DAY) return rtf.format(-Math.floor(ms / HOUR), 'hour')
  if (ms < 60 * DAY) return rtf.format(-Math.floor(ms / DAY), 'day')
  return new Date(at).toLocaleDateString(intlLocale(language), { year: 'numeric', month: 'short', day: 'numeric' })
}

/**
 * When something was last seen, to follow "at": "9:12 PM" today, "9:12 PM
 * yesterday", "9:12 PM on Monday" this week, "9:12 PM on 24 Nov" before
 * that, with the year once it is not this year's (KB-0398: the time alone
 * read as today after a day had passed). The clock is the phone's own (12 or
 * 24 hours), the day in the app's language.
 */
export function seenAt({ t, language }: Pick<Translator, 't' | 'language'>, ms: number, now = Date.now()): string {
  const at = new Date(ms)
  const time = at.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
  const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const today = new Date(now)
  // Calendar days, not 24-hour spans: 11 PM yesterday is "yesterday" at 1 AM.
  const daysAgo = Math.round((day(today) - day(at)) / DAY)
  if (daysAgo <= 0) return time
  if (daysAgo === 1) return t('mobile.time.yesterday', { time })
  if (daysAgo < 7) return t('mobile.time.onDay', { time, day: at.toLocaleDateString(intlLocale(language), { weekday: 'long' }) })
  const date = at.toLocaleDateString(intlLocale(language), { day: 'numeric', month: 'short', ...(at.getFullYear() === today.getFullYear() ? {} : { year: 'numeric' }) })
  return t('mobile.time.onDay', { time, day: date })
}

/** `4:07`, `1:04:07`: how long something has been going. */
export function clock(seconds: number): string {
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = String(seconds % 60).padStart(2, '0')
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', reg: '®', trade: '™', copy: '©' }

function decode(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, ref: string) => {
    if (ref.startsWith('#x') || ref.startsWith('#X')) return String.fromCodePoint(parseInt(ref.slice(2), 16))
    if (ref.startsWith('#')) return String.fromCodePoint(parseInt(ref.slice(1), 10))
    return ENTITIES[ref.toLowerCase()] ?? whole
  })
}

/**
 * Steam's system-requirements HTML as plain lines: tags stripped first and
 * entities decoded after, so a literal `&lt;9.0&gt;` survives (as kryo.to does).
 */
export function requirementLines(html: string | undefined): string[] {
  if (!html) return []
  return decode(html.replace(/<br\s*\/?>/gi, '\n').replace(/<\/li>/gi, '\n').replace(/<[^>]*>/g, ''))
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter((line) => line && !/^(minimum|recommended)\s*:?\s*$/i.test(line))
}

/** Steam's wording for a share of positive reviews: a message's key. */
export function reviewVerdict(percent: number): string {
  if (percent >= 95) return 'mobile.game.verdict.overwhelming'
  if (percent >= 80) return 'mobile.game.verdict.veryPositive'
  if (percent >= 70) return 'mobile.game.verdict.mostlyPositive'
  if (percent >= 40) return 'mobile.game.verdict.mixed'
  return 'mobile.game.verdict.mostlyNegative'
}
