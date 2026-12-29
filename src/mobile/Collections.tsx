import { useEffect, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, ExternalLink, Globe, Link2, Lock, Pencil, Plus, Trash2, X } from '@/ui/pixel-icons'
import { Button, IconButton, Modal } from '@/ui'
import { arrange, orderSaver, ownIds, step } from '@/lib/collection-order'
import { cn } from '@/lib/utils'
import { API, openExternal } from '@/mobile/auth'
import { useApp } from '@/mobile/context'
import { accountMachines, RemoteOff, type AccountMachine } from '@/mobile/link'
import { request } from '@/mobile/net'
import { Block, Busy, Note, Notice, PageHeader, Poster, Sheet, SheetRow } from '@/mobile/parts'
import { FieldRow, RichField, Status, TextField } from '@/mobile/account/forms'
import { editableText } from '@/rich/mentions'
import { useI18n, useT, T } from '@/i18n'
import { midSentence } from '@/mobile/request-api'

type Game = { slug: string; title: string; cover: string | null; nsfw: boolean; sizeBytes: number | null }
type Collection = { id: string; name: string; href: string; role: 'owner' | 'collaborator' | 'following' | 'visitor'; games: Game[] }

/** Who can see a collection (kryo.to lib/collections.ts COLLECTION_VISIBILITY_LABELS and their hints), as message keys. */
type Visibility = 'private' | 'unlisted' | 'public'
const VISIBILITY: { value: Visibility; label: string; hint: string; icon: typeof Lock }[] = [
  { value: 'private', label: 'mobile.collections.visibility.private', hint: 'mobile.collections.visibilityHint.private', icon: Lock },
  { value: 'unlisted', label: 'mobile.collections.visibility.unlisted', hint: 'mobile.collections.visibilityHint.unlisted', icon: Link2 },
  { value: 'public', label: 'mobile.collections.visibility.public', hint: 'mobile.collections.visibilityHint.public', icon: Globe },
]
/** kryo.to lib/collections.ts; the server enforces them and says so. */
const NAME_MAX = 80
const DESCRIPTION_MAX = 500

/** One of the account's own collections as `/api/account/collections` lists it: its words, which the sync list leaves out. */
type Details = { id: string; name: string; description: string; visibility: Visibility }

const size = (bytes: number) => (bytes >= 1024 ** 3 ? `${(bytes / 1024 ** 3).toFixed(1)} GB` : `${Math.max(1, Math.round(bytes / 1024 ** 2))} MB`)
const path = (id: string) => `${API}/api/account/collections/${encodeURIComponent(id)}`

/** The last save of the collections' own order: a screen opened meanwhile reads the list after it, not the old order. */
let ordering: Promise<unknown> = Promise.resolve()

/** The account's collections and the ones it follows (kryo.to `/api/account/collections/sync`). */
function useCollections() {
  const { token, fail } = useApp()
  const [list, setList] = useState<Collection[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const load = () => {
    if (!token) return
    setError(null)
    void ordering
      .then(() => request<{ collections?: Collection[] }>(`${API}/api/account/collections/sync`, { token }))
      .then((r) => setList(r.json.collections ?? []))
      .catch((e: unknown) => setError(fail(e)))
  }
  useEffect(load, [token]) // eslint-disable-line react-hooks/exhaustive-deps
  return { list, error, reload: load, setList }
}

/**
 * Move one of the account's own collections a place up or down. Shown at once;
 * the server's own sentence and the old order come back if it says no.
 */
function useMove(list: Collection[] | null, setList: (change: (l: Collection[] | null) => Collection[] | null) => void) {
  const { token, fail, toast } = useApp()
  const save = useRef<ReturnType<typeof orderSaver>>(null)
  return (id: string, by: -1 | 1) => {
    const now = ownIds(list ?? [])
    const next = step(now, id, by)
    if (!next) return
    const url = `${API}/api/account/collections`
    save.current ??= orderSaver({
      read: async () => (await request(url, { token })).json,
      write: (ids) => request(url, { method: 'PATCH', token, body: { ids } }),
      show: (ids) => setList((l) => l && arrange(l, ids)),
    })
    // A toast, not a line in the list: the row can be far down.
    const saved = save.current(now, next).catch((e: unknown) => toast(fail(e)))
    ordering = Promise.all([ordering, saved])
  }
}

/**
 * A small button on a row: 32px drawn, 46px to press in either design (8px past the
 * padding edge, 7 past the 1px border). Neighbours stand 16px apart (MOVES), so two
 * press areas never meet: a press 21px off-centre still lands on its own button,
 * whatever sub-pixel place the row gets.
 */
const MOVE = "relative before:absolute before:-inset-[8px]! before:content-['']"
const MOVES = "flex shrink-0 gap-4"

/** A collection; with `moves`, one of your own that can stand higher or lower. */
function Row({ collection, onOpen, moves }: { collection: Collection; onOpen: () => void; moves?: { up?: () => void; down?: () => void } }) {
  const t = useT()
  const cover = collection.games.find((g) => g.cover)
  return (
    <div className="kryo-radius flex items-center gap-3 border border-border bg-card pe-3">
      <button type="button" onClick={onOpen} className="flex min-w-0 grow items-center gap-3 p-2 text-start">
        {cover ? <Poster src={cover.cover} title={collection.name} nsfw={cover.nsfw} ratio="aspect-video" className="w-20 shrink-0" small /> : <span aria-hidden className="m-trace-cells kryo-radius aspect-video w-20 shrink-0 border border-border" />}
        <span className="grid min-w-0 grow">
          <span className="truncate text-sm font-bold text-foreground">{collection.name}</span>
          <span className="text-[11px] text-muted-foreground">
            {t(collection.role === 'collaborator' ? 'mobile.collections.gameCountShared' : 'settings.storage.count', { count: collection.games.length })}
          </span>
        </span>
      </button>
      {moves ? (
        <span className={MOVES}>
          <IconButton label={t('settings.downloadOrder.moveNameUp', { name: collection.name })} disabled={!moves.up} onClick={moves.up} className={MOVE}>
            <ArrowUp className="size-3.5" />
          </IconButton>
          <IconButton label={t('settings.downloadOrder.moveNameDown', { name: collection.name })} disabled={!moves.down} onClick={moves.down} className={MOVE}>
            <ArrowDown className="size-3.5" />
          </IconButton>
        </span>
      ) : null}
    </div>
  )
}

/** Who can see it, as three choices that each say what they do (kryo.to components/collections/visibility-choice.tsx). */
function VisibilityChoice({ value, onChange, disabled }: { value: Visibility; onChange: (v: Visibility) => void; disabled?: boolean }) {
  const t = useT()
  return (
    <div role="radiogroup" aria-label={t('mobile.collections.whoCanSeeIt')} className="grid gap-1.5">
      {VISIBILITY.map(({ value: option, label, hint, icon: Icon }) => {
        const on = option === value
        return (
          <button
            key={option}
            type="button"
            role="radio"
            aria-checked={on}
            disabled={disabled}
            onClick={() => onChange(option)}
            className={cn('kryo-radius flex w-full items-start gap-2.5 border px-3 py-2.5 text-start transition-colors disabled:opacity-50', on ? 'border-foreground bg-secondary/60 text-foreground' : 'border-border text-muted-foreground')}
          >
            <Icon className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            <span className="grid min-w-0 flex-1 gap-0.5">
              <span className="text-[11px] font-bold uppercase tracking-wider">{t(label)}</span>
              <span className="text-[11px] leading-snug text-muted-foreground">{t(hint)}</span>
            </span>
          </button>
        )
      })}
    </div>
  )
}

/**
 * A new collection, or the words of one (`details`): its name, its
 * description in the shared editor, and who can see it (the owner only).
 */
function CollectionForm({ details, canHide = true, onClose, onSaved }: { details?: Details; canHide?: boolean; onClose: () => void; onSaved: (saved: { id: string; name: string }) => void }) {
  const t = useT()
  const { token, fail } = useApp()
  const [name, setName] = useState(details?.name ?? '')
  const [description, setDescription] = useState(details ? editableText(details.description) : '')
  const [visibility, setVisibility] = useState<Visibility>(details?.visibility ?? 'private')
  const [error, setError] = useState<string | null>(null)
  const next = { name: name.trim(), description: description.trim() }
  const patch = details
    ? {
        ...(next.name !== details.name ? { name: next.name } : null),
        ...(next.description !== editableText(details.description).trim() ? { description: next.description } : null),
        ...(canHide && visibility !== details.visibility ? { visibility } : null),
      }
    : { ...next, visibility }
  const ready = !!next.name && Object.keys(patch).length > 0
  const save = async () => {
    if (!ready) return
    setError(null)
    try {
      if (details) {
        await request(path(details.id), { method: 'PATCH', token, body: patch })
        onSaved({ id: details.id, name: next.name })
      } else {
        const { json } = await request<{ collection: { id: string; name: string } }>(`${API}/api/account/collections`, { method: 'POST', token, body: patch })
        onSaved(json.collection)
      }
    } catch (e) {
      setError(fail(e))
    }
  }
  return (
    <Modal
      title={details ? t('mobile.collections.editCollection') : t('game.menu.newCollection')}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button variant="primary" disabled={!ready} onClick={save}>
            {details ? t('chat.file.save') : t('friends.group.create')}
          </Button>
        </>
      }
    >
      {details ? null : <Note>{t('mobile.collections.aListOfGamesYou')}</Note>}
      <FieldRow label={t('shell.sites.name')} counter={`${name.length}/${NAME_MAX}`}>
        <TextField value={name} onChange={setName} max={NAME_MAX} placeholder={t('mobile.collections.coOpNightsShortAnd')} label={t('shell.sites.name')} />
      </FieldRow>
      <FieldRow label={t('mobile.collections.descriptionOptional')}>
        <RichField value={description} onChange={setDescription} max={DESCRIPTION_MAX} rows={3} placeholder={t('mobile.collections.whatTiesTheseGamesTogether')} label={t('mobile.game.description')} />
      </FieldRow>
      {canHide ? (
        <FieldRow label={t('mobile.collections.whoCanSeeIt')}>
          <VisibilityChoice value={visibility} onChange={setVisibility} />
        </FieldRow>
      ) : null}
      <Status msg={error} />
    </Modal>
  )
}

/** Everything the account keeps and follows, and a new one; Discover opens on kryo.to. */
export function CollectionsPage() {
  const t = useT()
  const { back, push, signedIn, signIn } = useApp()
  const { list, error, reload, setList } = useCollections()
  const move = useMove(list, setList)
  const [creating, setCreating] = useState(false)
  if (!signedIn) {
    return (
      <>
        <PageHeader title={t('shell.menu.collections')} onBack={back} />
        <div className="p-4">
          <Notice title={t('mobile.collections.signInToSeeYour')} body={t('mobile.collections.yourListsAndTheOnes')}>
            <Button variant="primary" onClick={signIn}>
              {t('chat.web.signIn')}
            </Button>
          </Notice>
        </div>
      </>
    )
  }
  const mine = list?.filter((c) => c.role === 'owner' || c.role === 'collaborator') ?? []
  const following = list?.filter((c) => c.role === 'following') ?? []
  const own = ownIds(mine)
  const moves = (c: Collection) => {
    const at = own.indexOf(c.id)
    if (at < 0 || own.length < 2) return undefined
    return { up: at > 0 ? () => move(c.id, -1) : undefined, down: at < own.length - 1 ? () => move(c.id, 1) : undefined }
  }
  return (
    <>
      <PageHeader
        title={t('shell.menu.collections')}
        onBack={back}
        right={
          <IconButton label={t('game.menu.newCollection')} onClick={() => setCreating(true)}>
            <Plus className="size-4" />
          </IconButton>
        }
      />
      <div className="grid gap-4 p-4">
        {error ? <Notice title={t('mobile.collections.couldNotLoadYourCollections')} body={error} retry={reload} /> : null}
        {!list && !error ? <Busy /> : null}
        {list && list.length === 0 ? (
          <Notice title={t('mobile.collections.noCollectionsYet')} body={t('mobile.collections.putGamesTogetherInA')}>
            <Button variant="primary" onClick={() => setCreating(true)}>
              <Plus className="size-3.5" />
              {t('game.menu.newCollection')}
            </Button>
          </Notice>
        ) : null}
        {mine.length ? (
          <Block title={t('game.menu.yourCollections')}>
            {mine.map((c) => (
              <Row key={c.id} collection={c} moves={moves(c)} onOpen={() => push({ kind: 'collection', id: c.id })} />
            ))}
          </Block>
        ) : null}
        {following.length ? (
          <Block title={t('library.sidebar.following')}>
            {following.map((c) => (
              <Row key={c.id} collection={c} onOpen={() => push({ kind: 'collection', id: c.id })} />
            ))}
          </Block>
        ) : null}
        <Button size="sm" className="justify-self-start" onClick={() => void openExternal(`${API}/collections/discover`)}>
          {t('mobile.collections.discoverCollections')}
          <ExternalLink className="size-3" aria-label={t('mobile.game.opensKryoTo')} />
        </Button>
      </div>
      {creating ? (
        <CollectionForm
          onClose={() => setCreating(false)}
          onSaved={(c) => {
            setCreating(false)
            reload()
            push({ kind: 'collection', id: c.id })
          }}
        />
      ) : null}
    </>
  )
}

/**
 * One collection: its games, and sending all of it to a PC through Remote.
 * Yours (or shared with you): edit its words, put its games in order, take one
 * out, delete it (the owner). Followed: Unfollow. The server checks what each
 * person may change and says so.
 */
export function CollectionPage({ id }: { id: string }) {
  const i18n = useI18n()
  const { t } = i18n
  const { back, push, token, toast, fail, remote, remoteWasOff } = useApp()
  const { list, error, reload, setList } = useCollections()
  const [pcs, setPcs] = useState<AccountMachine[] | null>(null)
  const [picking, setPicking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [editing, setEditing] = useState<Details | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [status, setStatus] = useState<string | null>(null)
  const collection = list?.find((c) => c.id === id) ?? null
  const remoteOn = remote?.enabled === true
  const owner = collection?.role === 'owner'
  const editor = owner || collection?.role === 'collaborator'

  useEffect(() => {
    if (!token || !remoteOn) return
    accountMachines(token)
      .then((m) => setPcs(m.filter((x) => x.kind === 'desktop')))
      .catch((e: unknown) => {
        if (e instanceof RemoteOff) remoteWasOff()
        else setPcs([])
      })
  }, [token, remoteOn]) // eslint-disable-line react-hooks/exhaustive-deps

  const send = async (pc: AccountMachine) => {
    setPicking(false)
    setBusy(true)
    try {
      await request(`${API}/api/desktop/remote`, { method: 'POST', token, body: { action: 'collection', installId: pc.id, collectionId: id } })
      toast(pc.online ? t('mobile.collections.sentToNameItQueues', { name: pc.name }) : t('mobile.collections.sentNameStartsItWhen', { name: pc.name }))
    } catch (e) {
      toast(fail(e))
    } finally {
      setBusy(false)
    }
  }
  const unfollow = async () => {
    setBusy(true)
    try {
      await request(`${path(id)}/follow`, { method: 'DELETE', token })
      setList((l) => l?.filter((c) => c.id !== id) ?? null)
      toast(t('mobile.collections.unfollowed'))
      back()
    } catch (e) {
      toast(fail(e))
    } finally {
      setBusy(false)
    }
  }

  /** Its words come from the account's own list: the sync list only carries names and games. */
  const edit = async () => {
    try {
      const { json } = await request<{ collections?: Details[] }>(`${API}/api/account/collections`, { token })
      const found = json.collections?.find((c) => c.id === id)
      if (found) setEditing(found)
      else toast(t('mobile.collections.onlyItsOwnerCanChange'))
    } catch (e) {
      toast(fail(e))
    }
  }

  /** Show a change at once; the server's own sentence and the old order come back if it says no. */
  const change = async (games: Game[], call: () => Promise<unknown>) => {
    if (!collection) return
    const before = collection.games
    setStatus(null)
    setList((l) => l?.map((c) => (c.id === id ? { ...c, games } : c)) ?? null)
    try {
      await call()
    } catch (e) {
      setList((l) => l?.map((c) => (c.id === id ? { ...c, games: before } : c)) ?? null)
      setStatus(fail(e))
    }
  }
  const move = async (index: number, by: -1 | 1) => {
    if (!collection) return
    const games = [...collection.games]
    const to = index + by
    if (to < 0 || to >= games.length) return
    ;[games[index], games[to]] = [games[to]!, games[index]!]
    await change(games, async () => {
      // The whole order goes in one request, the games this list does not show (not published yet) where they were.
      const { json } = await request<{ slugs?: string[] }>(`${path(id)}/items`, { token })
      const shown = new Set(games.map((g) => g.slug))
      const next = games.map((g) => g.slug)
      let at = 0
      const slugs = (json.slugs ?? []).map((slug) => (shown.has(slug) ? next[at++]! : slug))
      await request(`${path(id)}/items`, { method: 'PATCH', token, body: { slugs: at === next.length ? slugs : next } })
    })
  }
  const remove = (game: Game) =>
    change(
      (collection?.games ?? []).filter((g) => g.slug !== game.slug),
      () => request(`${path(id)}/items?slug=${encodeURIComponent(game.slug)}`, { method: 'DELETE', token }),
    )
  const destroy = async () => {
    try {
      await request(path(id), { method: 'DELETE', token })
      setDeleting(false)
      setList((l) => l?.filter((c) => c.id !== id) ?? null)
      toast(collection ? t('mobile.collections.deletedName', { name: collection.name }) : t('mobile.collections.deleted'))
      back()
    } catch (e) {
      setDeleting(false)
      toast(fail(e))
    }
  }

  const total = collection?.games.reduce((sum, g) => sum + (g.sizeBytes ?? 0), 0) ?? 0
  return (
    <>
      <PageHeader
        title={collection?.name ?? t('mobile.collections.collection')}
        onBack={back}
        right={
          editor ? (
            <IconButton label={t('mobile.collections.editCollection')} onClick={edit}>
              <Pencil className="size-3.5" />
            </IconButton>
          ) : undefined
        }
      />
      <div className="grid gap-4 p-4">
        {error ? <Notice title={t('mobile.collections.couldNotLoadThisCollection')} body={error} retry={reload} /> : null}
        {!list && !error ? <Busy /> : null}
        {list && !collection ? <Notice title={t('mobile.collections.thisCollectionIsGone')} body={t('mobile.collections.itMayHaveBeenDeleted')} /> : null}
        {collection ? (
          <>
            <div className="grid gap-2">
              <Button variant="primary" disabled={busy || !collection.games.length || !remoteOn || !pcs?.length} onClick={() => (pcs?.length === 1 ? void send(pcs[0]!) : setPicking(true))}>
                {busy ? t('friends.inviteFriend.sending') : pcs?.length === 1 ? t('mobile.collections.installOnName', { name: pcs[0]!.name }) : t('mobile.collections.installOnAPc')}
              </Button>
              <Note>
                {!remoteOn
                  ? t('mobile.collections.turnOnRemoteInSettings')
                  : pcs && !pcs.length
                    ? t('mobile.collections.openKryotoDesktopOnA')
                    : total
                      ? t('mobile.collections.queuesUpTo', { size: size(total) })
                      : t('mobile.collections.queues')}
              </Note>
              {collection.role === 'following' ? (
                <Button disabled={busy} onClick={() => void unfollow()}>
                  {t('mobile.collections.unfollow')}
                </Button>
              ) : null}
            </div>
            <Status msg={status} />
            {collection.games.length ? (
              <ul className="grid gap-1.5">
                {collection.games.map((g, i) => (
                  <li key={g.slug} className="kryo-radius flex items-center gap-2 border border-border bg-card p-2">
                    <button type="button" onClick={() => push({ kind: 'game', slug: g.slug })} className="flex min-w-0 grow items-center gap-3 text-start">
                      <Poster src={g.cover} title={g.title} nsfw={g.nsfw} ratio="aspect-video" className="w-20 shrink-0" small />
                      <span className="grid min-w-0">
                        <span className="truncate text-sm text-foreground">{g.title}</span>
                        {g.sizeBytes ? <span className="text-[11px] tabular-nums text-muted-foreground"><bdi>{size(g.sizeBytes)}</bdi></span> : null}
                      </span>
                    </button>
                    {editor ? (
                      <span className={MOVES}>
                        <IconButton label={t('mobile.collections.moveTitleUp', { title: g.title })} disabled={i === 0} onClick={() => void move(i, -1)} className={MOVE}>
                          <ArrowUp className="size-3.5" />
                        </IconButton>
                        <IconButton label={t('mobile.collections.moveTitleDown', { title: g.title })} disabled={i === collection.games.length - 1} onClick={() => void move(i, 1)} className={MOVE}>
                          <ArrowDown className="size-3.5" />
                        </IconButton>
                        <IconButton label={t('mobile.collections.takeTitleOut', { title: g.title })} onClick={() => void remove(g)} className={MOVE}>
                          <X className="size-3.5" />
                        </IconButton>
                      </span>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : (
              <Notice title={t('shell.library.empty')} body={editor ? t('mobile.collections.addGamesFromAGames') : undefined} />
            )}
            {owner ? (
              <Button variant="danger" className="justify-self-start" onClick={() => setDeleting(true)}>
                <Trash2 className="size-3.5" />
                {t('mobile.collections.deleteCollection')}
              </Button>
            ) : null}
          </>
        ) : null}
      </div>
      <Sheet open={picking} onClose={() => setPicking(false)} title={t('mobile.collections.installOn')}>
        {(pcs ?? []).map((pc) => (
          <SheetRow key={pc.id} onClick={() => void send(pc)}>
            <span>
              <bdi>{pc.name}</bdi>
              {pc.online ? '' : ` (${midSentence(i18n, t('shell.offline'))})`}
            </span>
          </SheetRow>
        ))}
      </Sheet>
      {editing ? (
        <CollectionForm
          details={editing}
          canHide={owner}
          onClose={() => setEditing(null)}
          onSaved={({ name }) => {
            setEditing(null)
            setList((l) => l?.map((c) => (c.id === id ? { ...c, name } : c)) ?? null)
            toast(t('mobile.collections.saved'))
          }}
        />
      ) : null}
      {deleting && collection ? (
        <Modal
          title={t('mobile.collections.deleteCollection')}
          onClose={() => setDeleting(false)}
          footer={
            <>
              <Button variant="ghost" onClick={() => setDeleting(false)}>
                {t('mobile.library.keepIt')}
              </Button>
              <Button variant="danger" onClick={destroy}>
                {t('chat.pane.delete')}
              </Button>
            </>
          }
        >
          <p className="text-xs leading-relaxed text-foreground">
            <T k="mobile.collections.deleteQuestion" vars={{ name: collection.name }} tags={{ b: (c) => <span className="font-bold">{c}</span> }} />
          </p>
        </Modal>
      ) : null}
    </>
  )
}

/** "Add to a collection" on a game's page: the lists it may go in, or a new one with it in. */
export function AddToCollection({ open, onClose, slug, title }: { open: boolean; onClose: () => void; slug: string; title: string }) {
  const t = useT()
  const { token, toast, fail } = useApp()
  type Target = { id: string; name: string; contains?: boolean }
  const [lists, setLists] = useState<Target[] | null>(null)
  const [creating, setCreating] = useState(false)
  useEffect(() => {
    if (!open || !token) return
    setLists(null)
    request<{ collections?: Target[] }>(`${API}/api/account/collections?contains=${encodeURIComponent(slug)}`, { token })
      .then((r) => setLists(r.json.collections ?? []))
      .catch((e: unknown) => {
        toast(fail(e))
        onClose()
      })
  }, [open, token, slug]) // eslint-disable-line react-hooks/exhaustive-deps
  const add = async (list: Pick<Target, 'id' | 'name'>) => {
    onClose()
    try {
      await request(`${path(list.id)}/items`, { method: 'POST', token, body: { slug, title } })
      toast(t('mobile.collections.addedToName', { name: list.name }))
    } catch (e) {
      toast(fail(e))
    }
  }
  return (
    <>
      <Sheet open={open} onClose={onClose} title={t('mobile.game.addToACollection')}>
        {!lists ? <Busy /> : null}
        {lists?.length === 0 ? <Note className="px-1 py-3">{t('mobile.collections.youHaveNoCollectionsYet')}</Note> : null}
        {lists?.map((l) => (
          <SheetRow key={l.id} active={l.contains} onClick={() => (l.contains ? onClose() : void add(l))}>
            {l.name}
          </SheetRow>
        ))}
        {lists ? (
          <SheetRow
            onClick={() => {
              onClose()
              setCreating(true)
            }}
          >
            {t('game.menu.newCollection')}
            <Plus className="size-3.5" aria-hidden />
          </SheetRow>
        ) : null}
      </Sheet>
      {creating ? (
        <CollectionForm
          onClose={() => setCreating(false)}
          onSaved={(c) => {
            setCreating(false)
            void add(c)
          }}
        />
      ) : null}
    </>
  )
}
