// Run against `pnpm dev`. Every picture Kryoto Mobile shows opens in the one
// viewer (ui/PictureViewer.tsx, shared with Desktop): a game's screenshots and
// a comment's pictures, with kryo.to answered by stand-ins.
// SHOTS=<folder> keeps a picture of each screen; DESIGN=classic, THEME=light.
import assert from 'node:assert/strict'
import { chromium } from 'playwright'

const browser = await chromium.launch({ headless: true, ...(process.env.PLAYWRIGHT_CHANNEL ? { channel: process.env.PLAYWRIGHT_CHANNEL } : {}) })
const pass = (name) => console.log(`PASS ${name}`)
const picture = (w, h, word) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="#555"/><circle cx="${w / 2}" cy="${h / 2}" r="${h / 4}" fill="#999"/><text x="20" y="${h / 5}" font-size="${h / 8}" fill="#fff">${word}</text></svg>`
const shots = Array.from({ length: 5 }, (_, i) => `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/1/ss_${String(i).repeat(40)}.1920x1080.jpg?t=1`)
const attachments = [
  { id: 'a1', kind: 'image', url: 'https://dl.kryo.to/d/wide.png', name: 'wide.png', width: 1600, height: 900 },
  // One from before sizes were kept.
  { id: 'a2', kind: 'image', url: 'https://dl.kryo.to/d/tall.png', name: 'tall.png', width: null, height: null },
]
const comment = { id: 'c1', body: 'Look at this', createdAt: '2026-12-01T00:00:00Z', edited: false, deleted: false, author: { username: 'perktest', displayName: 'Perk Test', avatarUrl: null, tier: null }, attachments }
const errors = []

/** A phone with a game's page open. */
async function phone({ nsfw = false, held = null, broken = () => false } = {}) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true })
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript(() => localStorage.setItem('kryoto.mobile.token', 'test-token'))
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: process.env.THEME === 'light' ? 'light' : 'dark' })
  page.asked = []
  await page.route('https://kryo.to/**', (route) => {
    const p = new URL(route.request().url()).pathname
    page.asked.push(p)
    if (p === '/api/auth/me') return route.fulfill({ json: { user: { id: '1', username: 'perktest', displayName: 'Perk Test', features: {}, perks: [], recentAvatars: [], recentBanners: [] } } })
    if (p === '/api/games/test-game') return route.fulfill({ json: { game: { slug: 'test-game', title: 'Test Game', genres: [], version: '1.0', nsfw, created_at: '2026-11-01T00:00:00Z' }, related: [], art: { screenshots: shots } } })
    if (p === '/api/games/test-game/comments') return route.fulfill({ json: { comments: [comment] } })
    if (p === '/api/games') return route.fulfill({ json: { games: [], total: 0 } })
    if (p === '/api/games/search') return route.fulfill({ json: { results: [] } })
    return route.fulfill({ json: {} })
  })
  await page.route('https://dl.kryo.to/**', (route) => route.fulfill({ contentType: 'image/svg+xml', body: route.request().url().includes('tall') ? picture(600, 1200, 'tall') : picture(1600, 900, 'wide') }))
  await page.route(/\/ss_\d+\./, async (route) => {
    const [, n, w, h] = /ss_(\d)\d+\.(\d+)x(\d+)/.exec(route.request().url())
    page.asked.push(`${w}/${n}`)
    if (w === '1920') {
      await held
      if (broken()) return route.fulfill({ status: 503 })
    }
    await route.fulfill({ contentType: 'image/svg+xml', body: picture(Number(w), Number(h), `${n} at ${w}`) })
  })
  await page.goto('http://localhost:1423/mobile.html')
  await page.getByRole('navigation', { name: 'Main' }).waitFor({ timeout: 20_000 })
  await page.getByRole('button', { name: process.env.DESIGN === 'classic' ? /classic/i : 'Keep the new look' }).first().click()
  await page.getByRole('dialog', { name: 'Kryoto has a new look' }).waitFor({ state: 'detached' })
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('mobile-open-game', { detail: 'test-game', cancelable: true })))
  try {
    await page.getByRole('button', { name: 'Open screenshot 1 of 5' }).waitFor()
  } catch (e) {
    // What the phone shows instead, so a failure on CI can be read from its log.
    console.log('SCREEN', (await page.locator('body').innerText()).slice(0, 1500))
    console.log('ERRORS', errors.join(' | '))
    console.log('ASKED', page.asked.join(' '))
    throw e
  }
  return page
}
const shot = async (page, name) => {
  if (!process.env.SHOTS) return
  await page.waitForTimeout(500)
  await page.screenshot({ path: `${process.env.SHOTS}/${name}.png`, scale: 'css' })
}

try {
  let letThrough
  const page = await phone({ held: new Promise((done) => { letThrough = done }) })
  const viewer = page.getByRole('dialog')
  // The picture being looked at; its neighbours wait beside it, inert.
  const current = page.locator('[role="dialog"] .snap-center:not([inert])')
  const second = page.getByRole('button', { name: 'Open screenshot 2 of 5' })
  await second.locator('xpath=..').locator('img').waitFor()
  await second.scrollIntoViewIfNeeded()
  await shot(page, 'strip')
  assert.deepEqual(page.asked.filter((a) => a.startsWith('1920')), [], 'the strip asks for the small ones only')
  pass('the strip on a game page asks for the small copies only')

  await second.tap()
  await viewer.getByText('2 of 5').waitFor()
  const shown = current.getByAltText('Test Game, screenshot 2')
  await shown.waitFor()
  await page.waitForTimeout(300)
  assert.match(await shown.getAttribute('src'), /600x338/)
  const before = await shown.boundingBox()
  letThrough()
  await page.waitForFunction(() => /1920x1080/.test(document.querySelector('[role="dialog"] .snap-center:not([inert]) img')?.src ?? ''))
  assert.deepEqual(await shown.boundingBox(), before)
  await shot(page, 'viewer')
  pass('the small copy shows at once, and the big one takes over without moving')

  // A swipe is a scroll of the track, as the phone makes it.
  await page.evaluate(() => { const track = document.querySelector('[role="dialog"] .snap-x'); track.scrollLeft = track.clientWidth * 2 })
  await viewer.getByText('3 of 5').waitFor()
  await current.getByRole('button', { name: /real size/ }).tap()
  await current.getByRole('button', { name: /Fit the picture/ }).waitFor()
  await shot(page, 'viewer-zoomed')
  await current.getByRole('button', { name: /Fit the picture/ }).tap()
  await page.goBack()
  await viewer.waitFor({ state: 'detached' })
  await second.waitFor()
  pass('a swipe steps, a tap shows the real size, and Back closes the viewer but not the page')

  const wide = page.getByRole('button', { name: 'Open wide.png' })
  await wide.scrollIntoViewIfNeeded()
  await page.getByRole('button', { name: 'Open tall.png' }).waitFor()
  await shot(page, 'comment')
  await wide.tap()
  await viewer.getByText('1 of 2').waitFor()
  await page.keyboard.press('ArrowRight')
  await viewer.getByText('2 of 2').waitFor()
  await current.getByAltText('tall.png').waitFor()
  await shot(page, 'comment-viewer')
  await viewer.getByRole('button', { name: 'Close', exact: true }).tap()
  await viewer.waitFor({ state: 'detached' })
  assert.ok(await wide.evaluate((e) => e === document.activeElement), 'the focus goes back to the picture')
  pass("a comment's pictures open in the viewer and step through")
  await page.close()

  let down = true
  const adult = await phone({ nsfw: true, broken: () => down })
  const its = adult.locator('[role="dialog"] .snap-center:not([inert])')
  await adult.getByRole('button', { name: 'Open screenshot 1 of 5' }).tap()
  await its.getByText('This picture did not load.').waitFor()
  await shot(adult, 'viewer-failed')
  down = false
  await its.getByRole('button', { name: 'Try again' }).tap()
  await its.getByRole('button', { name: 'Show adult picture' }).waitFor()
  await its.locator('img').waitFor()
  await shot(adult, 'viewer-adult')
  await its.getByRole('button', { name: 'Show adult picture' }).tap()
  await its.getByRole('button', { name: 'Show adult picture' }).waitFor({ state: 'detached' })
  pass('one that failed has Try again, and an adult one stays blurred until shown')
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
