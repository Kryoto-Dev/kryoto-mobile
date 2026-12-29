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
  // A tab takes the open pages off with history.go; a page opened before that lands stays open.
  const libraryTab = nav.getByRole('button', { name: /^Library/ })
  await libraryTab.evaluate((tab, slug) => {
    tab.click()
    window.dispatchEvent(new CustomEvent('mobile-open-game', { detail: slug, cancelable: true }))
  }, SLUG)
  await page.waitForTimeout(600)
  assert.equal(await libraryTab.getAttribute('aria-current'), 'page', 'the Library tab is open')
  assert.ok(await page.getByRole('heading', { name: 'Test Game' }).first().isVisible(), 'the game page opened with the tab change is still open')
  await page.goBack()
  await page.getByRole('heading', { name: 'Test Game' }).first().waitFor({ state: 'detached' })
  assert.equal(await libraryTab.getAttribute('aria-current'), 'page', 'Back closed the game page, not the tab')
  pass('a page opened as a tab change goes stays open, and Back closes it')
  await profileTab.click()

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
  // Nothing lies over the cropper's buttons: the tabs once did, and a tap on Use opened Profile.
  const cropper = page.getByRole('dialog', { name: 'Edit avatar' })
  for (const name of ['Cancel', 'Use']) assert.ok(await cropper.getByRole('button', { name, exact: true }).evaluate((b) => { const r = b.getBoundingClientRect(); return b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)) }), `${name} can be pressed`)
  // The phone's Back is Cancel: the page behind and its changes stay.
  await page.goBack()
  await cropper.waitFor({ state: 'detached' })
  assert.equal(await name.inputValue(), 'Perk Tester')
  const again = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Upload avatar' }).click()
  await (await again).setFiles({ name: 'a.png', mimeType: 'image/png', buffer: PNG })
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
    const { createTranslator } = await import('/src/i18n/core.ts')
    const words = createTranslator('en', null, (await import('/src/i18n/messages/en/mobile.json')).default)
    const now = new Date(2026, 10, 28, 10, 0).getTime()
    return [seenAt(words, new Date(2026, 10, 28, 9, 12).getTime(), now), seenAt(words, new Date(2026, 10, 27, 23, 50).getTime(), now), seenAt(words, new Date(2026, 10, 24, 9, 12).getTime(), now), seenAt(words, new Date(2026, 9, 2, 9, 12).getTime(), now), seenAt(words, new Date(2025, 9, 2, 9, 12).getTime(), now)]
  })
  assert.ok(!/yesterday|on /.test(seen[0]), seen[0])
  assert.match(seen[1], /yesterday$/)
  assert.match(seen[2], / on [A-Z][a-z]+day$/)
  assert.match(seen[3], / on 2 Oct|Oct 2$/)
  assert.match(seen[4], /2025/)
  pass(`the offline line names the day after a day has passed (${seen.join(' | ')})`)

  // The New design, dark, on a small phone: the chosen words and icons can be read on what is under them.
  const small = await browser.newPage({ viewport: { width: 360, height: 640 } })
  await small.addInitScript(() => {
    localStorage.setItem('kryoto.mobile.token', 'test-token')
    localStorage.setItem('kryo:notice:design-shelf', '1')
    localStorage.setItem('kryoto.mobile.link', JSON.stringify({ lan: { host: '192.168.1.5:47821', token: 't', installId: 'lan-1', name: 'Test PC' } }))
  })
  const long = 'Wrath of the Mammoth Kingdoms WWWWWWWWWWWWWWWW: Definitive Edition'
  const row = (id, status) => ({ id, slug: id, title: long, status, received: 20, total: 100, speed: 1, extracted: 0, extractTotal: null, error: status === 'failed' ? 'The disk is full.' : null, queueOrder: 0, addedAt: 0, cover: null })
  await small.route('http://192.168.1.5:47821/**', (route) => route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, body: JSON.stringify({ protocol: 1, installId: 'lan-1', name: 'Test PC', version: '0.6.0', os: 'windows', games: [], running: [], downloads: [{ ...row('d1', 'downloading'), received: 95 }, row('d2', 'paused'), row(SLUG, 'failed')] }) }))
  let unreadable = false
  await small.route('https://kryo.to/**', (route) => {
    const p = new URL(route.request().url()).pathname
    const json = (data) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(data) })
    if (p === '/api/auth/me') return json({ user: me })
    if (p === `/api/games/${SLUG}`) return json({ game: { ...(unreadable ? { description: 'not a list' } : null), slug: SLUG, title: 'Test Game', genres: [], version: '1.0', created_at: '2026-11-01T00:00:00Z' }, related: [], art: {} })
    return json({})
  })
  await small.goto('http://localhost:1423/mobile.html')
  const smallNav = small.getByRole('navigation', { name: 'Main' })
  await smallNav.getByRole('button', { name: /^Library/ }).click()
  await small.getByRole('button', { name: /^Downloads/ }).first().click()
  await small.getByRole('button', { name: 'Resume' }).waitFor()
  await small.waitForTimeout(1500) // the name's letters settle
  const wide = await small.evaluate(() => [...document.querySelectorAll('.m-download')].map((e) => e.getBoundingClientRect().right).filter((r) => r > innerWidth))
  assert.deepEqual(wide, [], 'a long name does not push the downloads off the screen')
  pass('long names fit the downloads at 360 px')
  await small.evaluate((slug) => window.dispatchEvent(new CustomEvent('mobile-open-game', { detail: slug, cancelable: true })), SLUG)
  await small.getByRole('button', { name: 'Download failed on Test PC' }).waitFor()
  pass('a failed download says so on its game page')
  // An answer the app cannot read breaks that page alone, not the app.
  unreadable = true
  await small.goBack()
  await small.evaluate((slug) => window.dispatchEvent(new CustomEvent('mobile-open-game', { detail: slug, cancelable: true })), SLUG)
  await small.getByText('Something went wrong', { exact: true }).waitFor()
  assert.equal(await smallNav.count(), 1, 'the tab bar is still there')
  unreadable = false
  await small.getByRole('button', { name: 'Try again' }).click()
  await small.getByText('Something went wrong', { exact: true }).waitFor({ state: 'detached' })
  await small.locator('h1', { hasText: 'Test Game' }).first().waitFor()
  pass('an answer the app cannot read shows an error with Try again, and the app stays')
  await small.goBack()
  await smallNav.getByRole('button', { name: /^Profile/ }).click()
  await small.getByRole('button', { name: /^Kryos and perks/ }).first().click()
  await small.getByRole('radio', { name: 'Crypto' }).waitFor()
  await small.locator('.kx-ink--seg[data-ready]').first().waitFor({ state: 'attached' })
  const ratio = await small.getByRole('radio', { name: 'Crypto' }).evaluate((el) => {
    const pen = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true })
    const light = (color) => {
      pen.clearRect(0, 0, 1, 1)
      pen.fillStyle = color
      pen.fillRect(0, 0, 1, 1)
      const [r, g, b] = [...pen.getImageData(0, 0, 1, 1).data].map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4))
      return 0.2126 * r + 0.7152 * g + 0.0722 * b
    }
    const ink = el.parentElement.querySelector('.kx-ink--seg')
    const after = getComputedStyle(ink, '::after')
    const [a, b] = [light(getComputedStyle(el).color), light(after.content === 'none' ? getComputedStyle(ink).backgroundColor : after.backgroundColor)]
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
  })
  assert.ok(ratio > 4.5, `the chosen "Crypto" can be read (${ratio.toFixed(1)}:1)`)
  pass('the chosen donation method can be read in the New design, dark')
  await small.locator('.k-dropdown').first().click()
  await small.getByRole('listbox').waitFor()
  await small.goBack()
  await small.getByRole('listbox').waitFor({ state: 'detached' })
  assert.equal(await small.getByRole('radio', { name: 'Crypto' }).count(), 1, 'Back closed the list, not the claim form')
  await small.goBack()
  await small.getByRole('radio', { name: 'Crypto' }).waitFor({ state: 'detached' })
  pass('Back closes an open list first, then the page')

  // Kryoto Mobile Preview: Report works signed out, over the sign-in, and Back closes it alone.
  const signedOut = await browser.newPage({ viewport: { width: 390, height: 844 } })
  await signedOut.route(/\/src\/lib\/endpoint\.ts/, async (route) => {
    const res = await route.fetch()
    await route.fulfill({ response: res, body: (await res.text()).replace(/export const IS_PREVIEW_BUILD = [^\n]+/, 'export const IS_PREVIEW_BUILD = true;').replace('https://preview.kryo.to', 'https://kryo.to') })
  })
  await signedOut.route('https://kryo.to/**', (route) => {
    const start = new URL(route.request().url()).pathname === '/api/auth/device'
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(start ? { device_code: 'dc', user_code: 'KRYO-1234', verification_uri: 'https://kryo.to/device', verification_uri_complete: 'https://kryo.to/device', interval: 5, expires_in: 900 } : {}) })
  })
  await signedOut.goto('http://localhost:1423/mobile.html')
  await signedOut.getByRole('button', { name: 'Got it' }).click({ timeout: 20_000 })
  // A first start asks How Kryoto connects once, before Sign in.
  await signedOut.getByRole('button', { name: 'Continue', exact: true }).click()
  await signedOut.getByRole('button', { name: /^Sign in/ }).click()
  await signedOut.getByText('Waiting for approval').waitFor()
  await signedOut.getByRole('button', { name: /^Report a bug/ }).click()
  const send = signedOut.getByRole('button', { name: 'Send the report' })
  await send.waitFor({ timeout: 30_000 })
  await send.scrollIntoViewIfNeeded()
  assert.ok(await send.evaluate((el) => { const b = el.getBoundingClientRect(); return el.contains(document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2)) }), 'the form covers the sign-in it was opened over')
  await signedOut.evaluate(() => history.back())
  await send.waitFor({ state: 'detached' })
  assert.equal(await signedOut.getByText('Waiting for approval').count(), 1, 'the sign-in is still there')
  pass('Preview: Report opens over the sign-in and Back closes only the report')
} finally {
  await browser.close()
}
