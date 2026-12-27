import { cn } from '@/lib/utils'
import type { CatalogCard } from '@/mobile/catalog-store'
import { RevealArt, TitleBar } from '@/mobile/blur'
import { Poster } from '@/mobile/parts'
import { GenreIcon } from '@/mobile/genre-icons'
import { VerifiedShield } from '@/mobile/pixel-badges'
import { Triangle } from '@/ui/pixel-icons'
import { compactCount } from '@/library/Art'
import { useI18n } from '@/mobile/i18n'
import { midSentence } from '@/mobile/request-api'
import { hasProgress, nameRevealOf, PHASE_LABEL, revealOf, useLoadingWord, type UploadSlot } from '@/mobile/upload'

const DAY = 86_400_000
const HOUR = 3_600_000

/** A game whose build is under a week old says so: new to Kryoto, or a new build of one already here. */
function freshness(created: number | undefined, built: number | undefined, now = Date.now()): { kind: 'NEW' | 'UPD'; at: number } | null {
  if (created && now - created < 7 * DAY) return { kind: 'NEW', at: created }
  if (built && now - built < 7 * DAY && (!created || built - created > HOUR)) return { kind: 'UPD', at: built }
  return null
}

/** `06H`, `03D`: how long ago, in the site's own short form. */
function ageCode(at: number, now = Date.now()): string {
  const ms = Math.max(0, now - at)
  if (ms < HOUR) return 'NOW'
  if (ms < DAY) return `${String(Math.floor(ms / HOUR)).padStart(2, '0')}H`
  return `${String(Math.floor(ms / DAY)).padStart(2, '0')}D`
}

const badge = 'm-cover-badge kryo-pill pointer-events-none absolute bottom-2 start-2 z-[2] border border-border bg-background/90 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-foreground'

/** One game as kryo.to's Browse draws it: art, title, blurb, genres, then who made it, how big, how liked. */
export function CatalogGameCard({ game, onOpen }: { game: CatalogCard; onOpen: () => void }) {
  const fresh = freshness(game.created_at_ms, game.built_at_ms)
  const liked = game.rating >= 70
  const { t } = useI18n()
  return (
    <button type="button" onClick={onOpen} className="m-gamecard kryo-radius flex h-full w-full flex-col overflow-hidden border border-border bg-card text-start">
      <div className="m-gamecard__art relative border-b border-border">
        <Poster src={game.cover} title={game.title} nsfw={!!game.nsfw} ratio="aspect-video" className="!rounded-none !border-0" />
        {game.nsfw ? <span className={badge}>NSFW</span> : game.verified ? (
          <span className={cn(badge, 'inline-flex items-center gap-1 ps-1')}>
            <VerifiedShield label={t('mobile.badge.postedOnItsWay')} className="text-[11px]" />
            {t('mobile.game.verified')}
          </span>
        ) : null}
      </div>
      <div className="m-gamecard__body flex flex-1 flex-col gap-2 p-2.5">
        <h3 className="m-gamecard__title text-[13px] font-bold leading-tight tracking-tight text-foreground">{game.title}</h3>
        {game.short ? <p className="line-clamp-2 text-[11px] leading-relaxed text-muted-foreground">{game.short}</p> : null}
        {game.genres.length ? (
          <div className="mt-auto flex flex-wrap gap-1">
            {game.genres.slice(0, 3).map((g) => (
              <span key={g} className="m-genre inline-flex items-center gap-1 border border-border px-1.5 py-0.5 text-[9px] uppercase tracking-wider text-muted-foreground">
                <GenreIcon genre={g} />
                {g}
              </span>
            ))}
          </div>
        ) : (
          <div className="mt-auto" />
        )}
        <div className="m-gamecard__meta grid gap-1 border-t border-border pt-2 text-[10px] text-muted-foreground">
          <span className="truncate">{game.developer || t('mobile.library.unknown')}</span>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            {fresh ? (
              <span className="kryo-ascii-art text-[9px] tracking-wider text-foreground">
                {fresh.kind}
                <span className="text-muted-foreground">{' // '}</span>
                {ageCode(fresh.at)}
              </span>
            ) : null}
            {game.download_size ? <bdi>{game.download_size}</bdi> : null}
            {game.rating > 0 ? (
              // How many reviews the rating rests on follows it, short and muted
              // ("96% · 1.2K"), as on kryo.to's cards; the whole number is read aloud.
              <span className="flex items-center gap-1 text-foreground">
                <Triangle aria-hidden className={liked ? 'size-3 fill-current' : 'size-3 rotate-180'} />
                {game.rating}%<span className="sr-only">{` ${t(liked ? 'mobile.cards.positive' : 'mobile.cards.mixed')}`}</span>
                {game.reviews ? (
                  <>
                    <span aria-hidden className="text-muted-foreground">· {compactCount(game.reviews)}</span>
                    <span className="sr-only">, {t('game.card.reviewsCount', { count: game.reviews })}</span>
                  </>
                ) : null}
              </span>
            ) : null}
          </div>
        </div>
      </div>
    </button>
  )
}

/**
 * A game that is still arriving, as kryo.to's Browse draws it (components/upload-slot-card.tsx):
 * the art comes into focus and the name fills in as it uploads. Once it has a slug it
 * opens its coming-soon page, like the site's card.
 */
export function UploadCard({ upload, onOpen }: { upload: UploadSlot; onOpen?: () => void }) {
  const i18n = useI18n()
  const { t } = i18n
  const reveal = revealOf(upload)
  const word = useLoadingWord(upload)
  const percent = Math.round(Math.min(Math.max(upload.percent, 0), 100))
  const body = (
    <>
      <RevealArt cover={upload.cover} reveal={reveal} nsfw={upload.nsfw} className="aspect-video w-full border-b border-border" title={<TitleBar title={upload.title} reveal={nameRevealOf(upload)} />} />
      <div className="flex flex-1 flex-col gap-2.5 p-2.5">
        <h3 className="text-[13px] leading-tight tracking-tight">
          <TitleBar title={upload.title} reveal={nameRevealOf(upload)} />
        </h3>
        <div className="mt-auto flex items-center gap-2">
          <span className="truncate text-[10px] uppercase tracking-wider text-muted-foreground">{word}</span>
          {hasProgress(upload) ? (
            <>
              <span className="m-meter kryo-pill h-1 flex-1 overflow-hidden bg-muted">
                <span className="m-meter__fill block h-full bg-primary transition-[width] duration-500 ease-out" style={{ width: `${percent}%` }} />
              </span>
              <span className="shrink-0 text-[10px] text-foreground">{percent}%</span>
            </>
          ) : null}
        </div>
        <span className="border-t border-border pt-2 text-[10px] text-muted-foreground">{word === t(PHASE_LABEL[upload.phase]) ? t('mobile.soon.title') : t(PHASE_LABEL[upload.phase])}</span>
      </div>
    </>
  )
  const box = 'm-gamecard m-gamecard--arriving kryo-radius flex h-full w-full flex-col overflow-hidden border border-dashed border-border bg-card text-start'
  if (upload.slug && onOpen) {
    return (
      <button type="button" onClick={onOpen} className={box} aria-label={t('mobile.browse.arrivingFollow', { title: upload.title || t('bigpicture.screensaver.aGame') })}>
        {body}
      </button>
    )
  }
  return (
    <div className={box} aria-label={t('mobile.browse.arrivingNow', { title: upload.title || t('bigpicture.screensaver.aGame'), phase: midSentence(i18n, t(PHASE_LABEL[upload.phase])), percent: Math.round(reveal * 100) })}>
      {body}
    </div>
  )
}
