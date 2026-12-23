// Run against `pnpm dev`. Walks the screens Settings, Edit profile, badges and
// Download-with-no-PC through the real modules in Chromium, with kryo.to and
// the PC answered by stand-ins: no live account, nothing written anywhere.
import assert from 'node:assert/strict'
import { chromium } from 'playwright'

const SLUG = 'test-game'
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAYAAACp8Z5+AAAAEklEQVR42mNk+M9QzwAEjDAGACCDAv8cI7IoAAAAAElFTkSuQmCC', 'base64')

const me = {
  id: '1234567890123456',
  username: 'perktest',
  displayName: 'Perk Test',
  avatarUrl: null,
  bannerUrl: null,
  bio: 'Hello @friend',
  isSupporter: false,
  features: {},
  remote: { enabled: true, decided: true },
  email: 'perktest@example.test',
  emailVerifiedAt: '2026-01-01T00:00:00Z',
  hasPassword: true,
  isProfilePublic: true,
  isLibraryPublic: true,
  isAnonymous: false,
  perks: [],
  recentAvatars: [],
  recentBanners: [],
}

const browser = await chromium.launch({ headless: true, ...(process.env.PLAYWRIGHT_CHANNEL ? { channel: process.env.PLAYWRIGHT_CHANNEL } : {}) })
const pass = (name) => console.log(`PASS ${name}`)
// SHOTS=<folder>: also save a small picture of each screen, to look at.
const shots = process.env.SHOTS
const shot = async (page, name) => {
  if (shots) await page.screenshot({ path: `${shots}/${name}.png`, scale: 'css' })
}
try {
  const page = await browser.newPage({ viewport: { width: 375, height: 812 } })
  await page.addInitScript(() => localStorage.setItem('kryoto.mobile.token', 'test-token'))
  // Pictures are taken with motion reduced, so no screen is caught mid-slide (and reduced motion gets walked).
  if (shots) await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: process.env.THEME === 'light' ? 'light' : 'dark' })
  const calls = []
  let sent = false
  let installed = false
  // 70 collections of its own: the app is told of the first 60 of everything, and one shared with it.
  let order = Array.from({ length: 70 }, (_, i) => `${1000 + i}`)
  let refuseOrder = null
  let holdOrder = null
  const named = (id) => ({ id, name: `List ${id}` })
  await page.route('https://kryo.to/**', async (route) => {
    const req = route.request()
    const url = new URL(req.url())
    const p = url.pathname
    const method = req.method()
    calls.push({ method, path: p + url.search, body: req.postData() })
    const json = (data, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) })
    if (p === '/api/auth/me') return json({ user: me })
    if (p === '/api/notifications' && method === 'GET') {
      if (url.searchParams.get('limit') === '1') return json({ notifications: [], unreadCount: 3 })
      return json({ unreadCount: 3, notifications: [{ id: 'n1', title: 'New build of Test Game', body: 'It is out.', url: `/game/${SLUG}`, readAt: null }] })
    }
    if (p === '/api/notifications' && method === 'POST') return json({ marked: 1, unreadCount: 2 })
    if (p === '/api/account/profile' && method === 'GET') return json({ profile: null })
    if (p === '/api/account/profile' && method === 'PATCH') return json({ user: { ...me, ...JSON.parse(req.postData() ?? '{}') } })
    if (p === '/api/account/media') return json({ key: 'k', uploadUrl: 'https://s3.us-west-004.backblazeb2.com/bucket/avatar.webp?X-Amz-Signature=x', publicUrl: 'https://dl.kryo.to/d/avatar.webp' })
    if (p === '/api/auth/sessions') return json({ sessions: [{ id: 's1', deviceName: 'Kryoto Mobile', lastIp: null, lastUserAgent: null, createdAt: '2026-11-01T00:00:00Z', lastActiveAt: '2026-11-28T00:00:00Z', current: true }, { id: 's2', deviceName: 'Kryoto Desktop', lastIp: null, lastUserAgent: null, createdAt: '2026-11-01T00:00:00Z', lastActiveAt: '2026-11-27T00:00:00Z', current: false }] })
    if (p === '/api/account/recovery') return json({ hasCode: false, setAt: null, lastUsedAt: null })
    if (p === '/api/forge/agents') return json({ agents: [] })
    if (p === '/api/account/remote') return json({ remote: { enabled: true, decided: true } })
    if (p === '/api/desktop/remote' && method === 'GET') {
      const device = { installId: 'desktop-1234', name: 'Test PC', version: '0.4.1', os: 'windows', online: true, updatedAt: new Date().toISOString(), protocol: 3, running: [], games: installed ? [{ id: 'g1', title: 'Test Game', slug: SLUG, cover: null, header: null, playtimeSeconds: 0, lastPlayed: null, addedAt: 0, nsfw: false }] : [], downloads: sent && !installed ? [{ id: 'd1', slug: SLUG, title: 'Test Game', status: 'downloading', received: 10, total: 100, speed: 1, extracted: 0, extractTotal: null, error: null, queueOrder: 0, addedAt: 0 }] : [] }
      return json({ devices: [device] })
    }
    if (p === '/api/desktop/remote' && method === 'POST') {
      sent = true
      return json({ ok: true })
    }
    if (p === `/api/games/${SLUG}`) return json({ game: { slug: SLUG, title: 'Test Game', genres: ['Puzzle', 'Racing'], version: '1.0', size: '2 GB', download_size: '1 GB', created_at: '2026-11-01T00:00:00Z', source: 'Steam', view_count: 10, download_count: 5 }, related: [], art: {} })
    if (p === '/api/account/collections/sync') {
      const own = order.slice(0, 59).map((id) => ({ ...named(id), href: `/user/perktest/c/${id}`, role: 'owner', games: [] }))
      return json({ collections: [...own, { id: '9', name: 'Shared list', href: '/user/friend/c/9', role: 'collaborator', games: [] }] })
    }
    if (p === '/api/account/collections' && method === 'GET') return json({ collections: [...order.map(named), { id: '9', name: 'Shared list', ownerName: 'Friend' }] })
    if (p === '/api/account/collections' && method === 'PATCH') {
      const { ids } = JSON.parse(req.postData() ?? '{}')
      await holdOrder
      if (refuseOrder) return refuseOrder.body ? json(refuseOrder.body, refuseOrder.status) : route.fulfill({ status: refuseOrder.status, body: '' })
      order = ids
      return json({ ok: true })
    }
    if (p === '/api/games/search') return json({ results: [] })
    if (p === '/api/games') return json({ games: [], total: 0 })
    return json({})
  })
  await page.route('https://s3.us-west-004.backblazeb2.com/**', (route) => {
    calls.push({ method: route.request().method(), path: 'b2' })
    return route.fulfill({ status: 200, body: '' })
  })

  await page.goto('http://localhost:1423/mobile.html')
  const nav = page.getByRole('navigation', { name: 'Main' })
  const profileTab = nav.getByRole('button', { name: /^Profile/ })
  await profileTab.waitFor({ timeout: 20_000 })
  for (const label of ['Browse', 'Library', 'Profile']) assert.ok(await nav.getByRole('button', { name: new RegExp(`^${label}`) }).count(), `tab ${label}`)
  pass('tabs read Browse, Library, Profile')
  await page.getByLabel('3 new notifications').first().waitFor({ timeout: 10_000 })
  await shot(page, 'tabs')
  pass('the Profile tab shows the unread notifications')

  // The one-time message about the new look comes up by itself, and is answered once.
  await page.getByRole('button', { name: 'Keep the new look' }).click()
  await page.getByRole('dialog', { name: 'Kryoto has a new look' }).waitFor({ state: 'detached' })
  pass('the new-look message closes on its answer')

  await profileTab.click()
  await shot(page, 'profile')
  await page.getByRole('button', { name: /^Notifications/ }).first().click()
  await page.getByText('New build of Test Game').waitFor()
  await page.getByText('New build of Test Game').click()
  await page.getByRole('heading', { name: 'Test Game' }).first().waitFor({ timeout: 10_000 })
  assert.ok(calls.some((c) => c.method === 'POST' && c.path === '/api/notifications' && c.body?.includes('n1')), 'opening marks it read')
  pass('a game notification opens the game page in the app and is marked read')
  await page.goBack()
  await page.goBack()

  await page.getByRole('button', { name: /^Settings/ }).click()
  for (const group of ['This phone', 'Your PC and Remote', 'Your kryo.to account']) await page.getByText(group, { exact: true }).waitFor()
  for (const row of ['Notifications on this phone', 'Edit profile', 'Account', 'Appearance', 'Security', 'Kryos and perks']) assert.ok(await page.getByRole('button', { name: new RegExp(`^${row}`) }).count(), row)
  assert.equal(await page.getByText('Remote, away from home').count(), 1, 'Remote lives in Settings')
  await shot(page, 'settings')
  pass('Settings shows its groups and the account rows')

  await page.getByRole('button', { name: /^Security/ }).click()
  await page.getByText('Kryoto Desktop', { exact: true }).waitFor()
  for (const t of ['Current password', 'Recovery code', 'Delete account']) await page.getByText(t, { exact: true }).first().waitFor()
  assert.ok(await page.getByRole('button', { name: 'Revoke' }).count(), 'other sessions can be revoked')
  await shot(page, 'security')
  pass('Security opens with password, devices and account deletion')
  await page.goBack()

  await page.getByRole('button', { name: /^Notifications on this phone/ }).click()
  await page.getByText('Download finished').waitFor()
  await shot(page, 'phone')
  pass('the phone notification switches are in Settings')
  await page.goBack()

  await page.getByRole('button', { name: /^Edit profile Picture/ }).click()
  const name = page.getByLabel('Display name')
  await name.waitFor()
  await name.fill('Perk Tester')
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Upload avatar' }).click()
  await (await chooser).setFiles({ name: 'a.png', mimeType: 'image/png', buffer: PNG })
  await page.getByRole('button', { name: 'Use', exact: true }).click()
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await page.getByText('Profile saved.').waitFor({ timeout: 10_000 })
  const patch = calls.find((c) => c.method === 'PATCH' && c.path === '/api/account/profile')
  assert.ok(calls.some((c) => c.path === 'b2' && c.method === 'PUT'), 'the picture went to storage')
  assert.equal(JSON.parse(patch.body).displayName, 'Perk Tester')
  assert.equal(JSON.parse(patch.body).avatarUrl, 'https://dl.kryo.to/d/avatar.webp')
  assert.ok(await page.locator('textarea[aria-label="Bio"]').count(), 'the bio uses the shared editor')
  await shot(page, 'edit-profile')
  pass('Edit profile saves the name and an uploaded avatar')
  await page.goBack()
  await page.goBack()

  // Download with no PC linked: Connect, pick the PC, back on the game page with the download sent.
  await page.evaluate((slug) => window.dispatchEvent(new CustomEvent('mobile-open-game', { detail: slug, cancelable: true })), SLUG)
  await page.getByRole('button', { name: /^Download/ }).first().click()
  await page.getByText('Connect your PC and the download is sent to it.').waitFor()
  await shot(page, 'connect')
  await page.getByRole('button', { name: /Test PC/ }).click()
  await page.getByRole('button', { name: /^Downloading on Test PC/ }).waitFor({ timeout: 20_000 })
  assert.ok(calls.some((c) => c.method === 'POST' && c.path === '/api/desktop/remote' && c.body?.includes(`"slug":"${SLUG}"`)), 'the download was sent')
  await shot(page, 'game-downloading')
  pass('Download with no PC goes through Connect and back to the game, with the download sent')
  await page.getByLabel(/download running/).first().waitFor({ timeout: 10_000 })
  pass('the Library tab counts the download running')
  await page.getByRole('button', { name: 'Problem with this game?' }).click()
  await page.getByText('It does not work: get help').waitFor()
  await shot(page, 'problem-sheet')
  pass('the game page has one Problem with this game? sheet')
  await page.keyboard.press('Escape')
  await page.goBack()
  installed = true
  await page.getByRole('button', { name: 'Play', exact: true }).first().waitFor({ timeout: 20_000 })
  await page.getByRole('button', { name: /^Installed on Test PC/ }).waitFor()
  await shot(page, 'game-installed')
  pass('the game page shows Play once the PC has the game')

  // Your own collections, a place up or down.
  await page.goto('http://localhost:1423/mobile.html')
  await profileTab.click()
  await page.getByRole('button', { name: /^Collections/ }).first().click()
  const up = (id) => page.getByRole('button', { name: `Move List ${id} up` })
  const down = (id) => page.getByRole('button', { name: `Move List ${id} down` })
  const shown = async () => (await page.getByRole('button', { name: /^Move List \d+ up$/ }).evaluateAll((all) => all.map((b) => b.getAttribute('aria-label').match(/\d+/)[0])))
  await down('1000').waitFor()
  assert.equal(await up('1000').isDisabled(), true)
  assert.equal(await down('1058').isDisabled(), true)
  assert.equal(await page.getByRole('button', { name: 'Move Shared list up' }).count(), 0, "someone else's list does not move")
  const reach = await up('1001').evaluate((el) => {
    const box = el.getBoundingClientRect()
    const x = box.left + box.width / 2
    const y = box.top + box.height / 2
    return [[x - 21, y], [x + 21, y], [x, y - 21], [x, y + 21]].every(([a, b]) => document.elementFromPoint(a, b) === el)
  })
  assert.ok(reach, '44px to press')
  await shot(page, 'collections')
  const start = [...order]
  let release
  holdOrder = new Promise((r) => (release = r))
  await down('1000').click()
  await down('1000').click()
  assert.deepEqual((await shown()).slice(0, 3), ['1001', '1002', '1000'], 'shown at once')
  release()
  const settled = async (want) => {
    for (let i = 0; i < 50 && order.join() !== want.join(); i++) await page.waitForTimeout(100)
    assert.deepEqual(order, want)
  }
  await settled(['1001', '1002', '1000', ...start.slice(3)])
  pass('two quick moves end in the newest order, the collections not shown keep their places')
  for (const [status, body, words] of [
    [503, { error: 'Moving collections is not available right now.' }, 'Moving collections is not available right now.'],
    [404, { error: 'None of those collections are yours.' }, 'None of those collections are yours.'],
    [405, null, 'kryo.to cannot do this yet. Try again later.'],
  ]) {
    refuseOrder = { status, body }
    const before = await shown()
    await up('1002').click()
    await page.getByText(words).waitFor()
    assert.deepEqual(await shown(), before, `${status} leaves the order alone`)
  }
  await shot(page, 'collections-refused')
  refuseOrder = null
  await up('1002').click()
  await settled(['1002', '1001', '1000', ...start.slice(3)])
  pass('a refused move puts the old order back and says why; the next one saves')

  const seen = await page.evaluate(async () => {
    const { seenAt } = await import('/src/mobile/format.ts')
    const now = new Date(2026, 10, 28, 10, 0).getTime()
    return [seenAt(new Date(2026, 10, 28, 9, 12).getTime(), now), seenAt(new Date(2026, 10, 27, 23, 50).getTime(), now), seenAt(new Date(2026, 10, 24, 9, 12).getTime(), now), seenAt(new Date(2026, 9, 2, 9, 12).getTime(), now), seenAt(new Date(2025, 9, 2, 9, 12).getTime(), now)]
  })
  assert.ok(!/yesterday|on /.test(seen[0]), seen[0])
  assert.match(seen[1], /yesterday$/)
  assert.match(seen[2], / on [A-Z][a-z]+day$/)
  assert.match(seen[3], / on 2 Oct|Oct 2$/)
  assert.match(seen[4], /2025/)
  pass(`the offline line names the day after a day has passed (${seen.join(' | ')})`)
} finally {
  await browser.close()
}
