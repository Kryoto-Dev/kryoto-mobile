import { useState } from 'react'
import { RotateCcw } from '@/ui/pixel-icons'
import { Button } from '@/ui'
import { PictureThumb, PictureViewer } from '@/ui/PictureViewer'
import { useDesign } from '@/lib/design'
import { mediaRows } from '@/rich/attachment-layout'
import type { CommentAttachment } from '@/mobile/catalog'
import { useT } from '@/i18n'

/**
 * A comment's photos, GIFs, clips and audio, as on kryo.to: each whole at its
 * real shape, in the shared layout (rich/attachment-layout.ts), the space held
 * from the size kept at upload. A tap opens a picture full size, to step through
 * the comment's pictures from there; a clip plays where it is.
 */
export function Attachments({ items }: { items: CommentAttachment[] }) {
  const t = useT()
  const [open, setOpen] = useState<number | null>(null)
  const [learnt, setLearnt] = useState<Record<string, { width: number; height: number }>>({})
  const [failed, setFailed] = useState<Record<string, boolean>>({})
  // The new design: Try again on a clip that failed. A picture has its own.
  const shelf = useDesign() === 'shelf'
  const [attempt, setAttempt] = useState<Record<string, number>>({})
  const pictures = items.filter((a) => a.kind === 'image').map((a) => ({ ...a, ...learnt[a.id] }))
  const rows = mediaRows(items.filter((a) => a.kind !== 'audio').map((a) => ({ ...a, ...learnt[a.id] })))
  const learn = (a: CommentAttachment, width: number, height: number) => {
    if (!a.width && width && height) setLearnt((known) => ({ ...known, [a.id]: { width, height } }))
  }
  const fail = (a: CommentAttachment) => setFailed((known) => ({ ...known, [a.id]: true }))
  return (
    <div className="mt-1 grid gap-1">
      {rows.length ? (
        <div className="kryo-media">
          {rows.map((row) => (
            <div key={row.cells[0]!.item.id} className="kryo-media-row" style={{ maxWidth: row.maxWidth }}>
              {row.cells.map(({ item: a, ratio }) => {
                const cell = { flex: `${ratio} ${ratio} 0`, aspectRatio: String(ratio) }
                if (failed[a.id]) {
                  return (
                    <span key={a.id} style={cell} className="kryo-media-cell grid place-content-center justify-items-center gap-2 p-2 text-center text-[11px] text-muted-foreground">
                      {t('mobile.chat.thisFileDidNotLoad')}
                      {shelf ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            setFailed((known) => ({ ...known, [a.id]: false }))
                            setAttempt((n) => ({ ...n, [a.id]: (n[a.id] ?? 0) + 1 }))
                          }}
                        >
                          <RotateCcw className="size-3.5" aria-hidden />
                          {t('common.tryAgain')}
                        </Button>
                      ) : null}
                    </span>
                  )
                }
                if (a.kind === 'video') {
                  return (
                    <div key={a.id} style={cell} className="kryo-media-cell">
                      <video key={attempt[a.id] ?? 0} src={a.url} controls preload="metadata" playsInline onLoadedMetadata={(e) => learn(a, e.currentTarget.videoWidth, e.currentTarget.videoHeight)} onError={() => fail(a)} />
                    </div>
                  )
                }
                return (
                  <PictureThumb
                    key={a.id}
                    src={a.url}
                    label={t('chat.file.open', { name: a.name })}
                    onOpen={() => setOpen(pictures.findIndex((p) => p.id === a.id))}
                    onSize={(width, height) => learn(a, width, height)}
                    style={cell}
                    className="kryo-media-cell"
                    imgClassName="object-contain"
                  />
                )
              })}
            </div>
          ))}
        </div>
      ) : null}
      {items.filter((a) => a.kind === 'audio').map((a) => (
        <audio key={a.id} src={a.url} controls preload="metadata" className="w-full" />
      ))}
      {open !== null ? (
        <PictureViewer
          pictures={pictures.map((a) => ({ src: a.url, preview: a.url, alt: a.name, width: a.width, height: a.height }))}
          index={open}
          onIndex={setOpen}
          onClose={() => setOpen(null)}
        />
      ) : null}
    </div>
  )
}
