import { putUpload } from '@/mobile/net'
import { acct } from './api'
import { Fault } from '@/mobile/said'

/** What kryo.to's /api/account/media accepts. */
const ACCEPT = 'image/png,image/jpeg,image/webp,image/gif,image/avif'
/** lib/supporter-perks.ts ANIMATABLE_TYPES: the only types that can carry animation, so the only ones worth sniffing. */
const ANIMATABLE_TYPES: Record<string, true> = { 'image/gif': true, 'image/webp': true, 'image/avif': true }

/** The input must stay referenced until Android's chooser answers, or the page may collect it first. */
let chooser: HTMLInputElement | null = null

/** Ask for one picture; null when the player backs out. */
export function pickImage(): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = ACCEPT
    input.style.display = 'none'
    const done = (file: File | null) => {
      input.remove()
      if (chooser === input) chooser = null
      resolve(file)
    }
    input.addEventListener('change', () => done(input.files?.[0] ?? null))
    input.addEventListener('cancel', () => done(null))
    chooser = input
    document.body.appendChild(input)
    input.click()
  })
}

/**
 * Does this file actually move? Port of lib/supporter-perks.ts `isAnimated`: the
 * container says, not the content type. Unreadable counts as a still, the
 * direction that fails closed.
 */
export function isAnimated(bytes: Uint8Array): boolean {
  if (bytes.length < 16) return false
  const ascii = (at: number, len: number) => String.fromCharCode(...bytes.slice(at, at + len))
  if (ascii(0, 3) === 'GIF') return gifHasMultipleFrames(bytes)
  if (ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WEBP') return webpIsAnimated(bytes)
  if (ascii(4, 4) === 'ftyp') return ascii(8, Math.min(bytes.length, 64) - 8).includes('avis')
  return false
}

/** GIF holds one image descriptor (0x2C) per frame; walk the blocks rather than count the byte, which also turns up inside pixel data. */
function gifHasMultipleFrames(bytes: Uint8Array): boolean {
  const at = (i: number) => bytes[i] ?? 0
  let i = 13
  if (at(10) & 0x80) i += 3 * 2 ** ((at(10) & 0x07) + 1)
  let frames = 0
  while (i < bytes.length) {
    const block = at(i)
    if (block === 0x3b) return false
    if (block === 0x21) {
      i += 2
      while (i < bytes.length && at(i) !== 0) i += at(i) + 1
      i += 1
      continue
    }
    if (block === 0x2c) {
      frames += 1
      if (frames > 1) return true
      const packed = at(i + 9)
      i += 10
      if (packed & 0x80) i += 3 * 2 ** ((packed & 0x07) + 1)
      i += 1
      while (i < bytes.length && at(i) !== 0) i += at(i) + 1
      i += 1
      continue
    }
    // The walk lost the structure; guessing from here would be worse than admitting it.
    return false
  }
  return false
}

/** RIFF chunk walk; an ANIM or ANMF chunk is what makes a WebP animated. */
function webpIsAnimated(bytes: Uint8Array): boolean {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let i = 12
  while (i + 8 <= bytes.length) {
    const tag = String.fromCharCode(bytes[i] ?? 0, bytes[i + 1] ?? 0, bytes[i + 2] ?? 0, bytes[i + 3] ?? 0)
    if (tag === 'ANIM' || tag === 'ANMF') return true
    const size = view.getUint32(i + 4, true)
    i += 8 + size + (size % 2)
    if (size === 0) break
  }
  return false
}

/**
 * What to do with a picked file, as the web's `pickMedia` decides:
 * a still goes to the cropper; an animated one is kept as it is when the account
 * holds the animated-media perk (a canvas can only take one frame, so cropping
 * would flatten it), and otherwise goes to the cropper as the still it will become.
 */
export async function classifyImage(file: File, mayAnimate: boolean): Promise<'crop' | 'keep' | 'flatten'> {
  if (!ANIMATABLE_TYPES[file.type]) return 'crop'
  let moving: boolean
  try {
    moving = isAnimated(new Uint8Array(await file.arrayBuffer()))
  } catch {
    moving = false
  }
  if (!moving) return 'crop'
  return mayAnimate ? 'keep' : 'flatten'
}

/** What is said when a picture did not go up, by what it is for: message keys. */
const DID_NOT_UPLOAD = {
  avatar: 'mobile.edit.pictureDidNotUpload',
  avatar_still: 'mobile.edit.pictureDidNotUpload',
  banner: 'mobile.edit.bannerDidNotUpload',
  donation_proof: 'mobile.edit.screenshotDidNotUpload',
} as const

/** The side of the still frame an animated avatar goes up with; the site keeps it under 256 KB. */
const STILL_SIZE = 256

/**
 * The first frame of a moving picture as a small still (WebP, PNG where the
 * WebView cannot write WebP): a canvas only ever takes one frame.
 */
export async function stillFrame(blob: Blob): Promise<Blob> {
  const url = URL.createObjectURL(blob)
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image()
      i.onload = () => resolve(i)
      i.onerror = () => reject(new Fault('mobile.edit.couldNotRead'))
      i.src = url
    })
    const side = Math.min(STILL_SIZE, img.naturalWidth || STILL_SIZE, img.naturalHeight || STILL_SIZE)
    const canvas = document.createElement('canvas')
    canvas.width = side
    canvas.height = side
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Fault('mobile.edit.couldNotRead')
    // Cover the square, as the avatar is drawn.
    const scale = Math.max(side / img.naturalWidth, side / img.naturalHeight)
    const w = img.naturalWidth * scale
    const h = img.naturalHeight * scale
    ctx.drawImage(img, (side - w) / 2, (side - h) / 2, w, h)
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : canvas.toBlob((p) => (p ? resolve(p) : reject(new Fault('mobile.edit.couldNotRead'))), 'image/png')), 'image/webp', 0.85),
    )
  } finally {
    URL.revokeObjectURL(url)
  }
}

/**
 * Store a picture and return the address it is served from.
 *
 * `POST /api/account/media` answers a presigned PUT to kryo.to's file host; the
 * bytes go there directly through `putUpload` (net.ts: the native `net_upload`
 * in the app, `fetch` in a browser preview). `animated` only ever asks for more
 * than the default; the server grants it from the account's perks.
 */
export async function uploadImage(token: string, blob: Blob, type: keyof typeof DID_NOT_UPLOAD, animated: boolean): Promise<string> {
  const contentType = blob.type || 'image/webp'
  const { uploadUrl, publicUrl } = await acct<{ uploadUrl: string; publicUrl: string }>(token, '/api/account/media', {
    method: 'POST',
    body: { type, contentType, size: blob.size, animated },
  })
  const status = await putUpload(uploadUrl, blob.type ? blob : new Blob([blob], { type: contentType }))
  if (status < 200 || status > 299) throw new Fault(DID_NOT_UPLOAD[type], { status: String(status) })
  return publicUrl
}
