// The phone pictures on kryo.to (public/mobile/*.webp), taken again from the app
// itself: its browser page with a sample PC on this network and kryo.to's own
// game page, with nobody's name in it.
//
//   pnpm dev                                          the page server, in another window
//   node scripts/screenshots.mjs --site ../kryo.to
//
// MOBILE_TEST_URL: another page server. PLAYWRIGHT_CHANNEL=msedge: an installed
// browser instead of Playwright's own. Covers and the game page come from the
// internet. Look at every picture before you commit it.
import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { chromium } from 'playwright'

const base = process.env.MOBILE_TEST_URL ?? 'http://localhost:1423'
const at = process.argv.indexOf('--site')
if (at < 0 || !process.argv[at + 1]) throw new Error('Say where kryo.to is: --site ../kryo.to')
const out = path.join(path.resolve(process.argv[at + 1]), 'public', 'mobile')
mkdirSync(out, { recursive: true })

// Android keeps this much of an 800 high screen for its status bar.
const STATUS_BAR = 32
const now = Math.floor(Date.now() / 1000)
const day = 86_400
const art = (app, file) => `https://cdn.cloudflare.steamstatic.com/steam/apps/${app}/${file}`
const game = (id, title, app, hours, ago, added) => ({
  id, title, slug: id, cover: art(app, 'library_600x900.jpg'), header: art(app, 'header.jpg'),
  playtimeSeconds: Math.round(hours * 3600), lastPlayed: now - ago, addedAt: now - added * day, nsfw: false,
})
const snapshot = {
  protocol: 1, installId: 'sample-pc', name: 'Gaming PC', version: '0.4.3', os: 'windows', running: [], downloads: [],
  games: [
    game('celeste', 'Celeste', 504230, 8.4, 1800, 20),
    game('cuphead', 'Cuphead', 268910, 5, 4 * day, 41),
    game('hades', 'Hades', 1145360, 20, 30 * day, 90),
    game('hollow-knight', 'Hollow Knight', 367520, 45, 3 * 3600, 75),
    game('stardew-valley', 'Stardew Valley', 413150, 63, 12 * day, 130),
    game('terraria', 'Terraria', 105600, 27, 60 * day, 160),
    game('undertale', 'Undertale', 391540, 2, 2 * day, 9),
  ],
}

const answers = { '/v1/snapshot': snapshot, '/v1/achievements': { achievements: [], unlocked: 0, total: 0 } }

const browser = await chromium.launch({ ...(process.env.PLAYWRIGHT_CHANNEL ? { channel: process.env.PLAYWRIGHT_CHANNEL } : {}) })
const context = await browser.newContext({
  viewport: { width: 360, height: 800 - STATUS_BAR }, deviceScaleFactor: 1.5, isMobile: true, hasTouch: true, colorScheme: 'dark', reducedMotion: 'reduce', locale: 'en-US',
})
await context.addInitScript(() => {
  localStorage.setItem('kryoto.mobile.guest', '1')
  localStorage.setItem('kryoto.mobile.link', JSON.stringify({ lan: { host: '192.168.1.20:47800', token: 'sample', installId: 'sample-pc', name: 'Gaming PC' } }))
})
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-private-network': 'true' }
await context.route('http://192.168.1.20:47800/**', (route) => {
  if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
  return route.fulfill({ json: answers[new URL(route.request().url()).pathname] ?? {}, headers: cors })
})
// The real game page, without who added and tested it, and without comments.
await context.route('https://kryo.to/api/games/**', async (route) => {
  const url = new URL(route.request().url())
  if (/\/(comments|writeups|players|looking|reactions)/.test(url.pathname)) return route.fulfill({ json: { comments: [], writeups: [], people: [] }, headers: cors })
  const answer = await route.fetch().catch(() => null)
  if (!answer?.ok()) return route.fulfill({ json: {}, headers: cors })
  const body = await answer.json()
  delete body.credits
  return route.fulfill({ json: body, headers: cors })
})
const page = await context.newPage()

async function save(name) {
  await page.waitForFunction(
    () => [...document.images].filter((i) => { const b = i.getBoundingClientRect(); return b.width > 0 && b.bottom > 0 && b.top < innerHeight }).every((i) => i.complete && i.naturalWidth > 0),
    null,
    { timeout: 30_000 },
  )
  await page.waitForTimeout(1500)
  const png = await page.screenshot()
  const data = await page.evaluate(async ({ url, top }) => {
    const image = new Image()
    image.src = url
    await image.decode()
    const canvas = Object.assign(document.createElement('canvas'), { width: image.naturalWidth, height: image.naturalHeight + top })
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = '#000'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(image, 0, top)
    return canvas.toDataURL('image/webp', 0.9)
  }, { url: `data:image/png;base64,${png.toString('base64')}`, top: STATUS_BAR * 1.5 })
  writeFileSync(path.join(out, `${name}.webp`), Buffer.from(data.split(',')[1], 'base64'))
  console.log(`${name}.webp`)
}

try {
  await page.goto(`${base}/mobile.html`)
  const nav = page.getByRole('navigation', { name: 'Main' })
  await nav.waitFor({ timeout: 20_000 })
  const keep = page.getByRole('button', { name: 'Keep the new look' })
  if (await keep.isVisible().catch(() => false)) await keep.click()
  await nav.getByRole('button', { name: 'Library' }).click()
  await page.getByText('7 games on Gaming PC').waitFor()
  await save('library')

  snapshot.running = ['celeste']
  await page.getByText('Celeste', { exact: true }).first().click()
  await page.getByRole('button', { name: 'Stop' }).first().waitFor({ timeout: 15_000 })
  await save('running')

  snapshot.running = []
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('mobile-open-game', { detail: 'hollow-knight', cancelable: true })))
  await page.getByText('Installed on Gaming PC').waitFor({ timeout: 20_000 })
  await save('store')
} finally {
  await browser.close()
}
