// Render Kryoto Mobile's Android icons from the logo.
//
//   pnpm brand
//
// Everything comes from src/ui/logo, the same grid the app draws its logo
// from, a whole number of pixels to the unit at every size. `gen/android`
// starts with Tauri's logo, and `tauri icon` would only draw a square picture
// of something else, so the launcher art comes from here:
//
//   res/mipmap-*/ic_launcher.png             a square tile, for old Androids
//   res/mipmap-*/ic_launcher_round.png       the same in a circle
//   res/mipmap-*/ic_launcher_foreground.png  the logo alone on transparency
//   res/drawable/ic_launcher_monochrome.xml  the shape Android 13's themed icons colour
//   res/mipmap-anydpi-v26/ic_launcher*.xml   the adaptive icon
//   res/values/ic_launcher_background.xml    the tile's colour
//   res/drawable/ic_notification.xml         the status bar's white logo
//   mobile/src-tauri/icons/                  the same tile for the README
//
// Deterministic: same code in, same pixels out.

import sharp from 'sharp'
import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { icon as iconGrid, toPaths } from '../src/ui/logo/scenes.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const tauri = path.join(root, 'mobile', 'src-tauri')
const res = path.join(tauri, 'gen', 'android', 'app', 'src', 'main', 'res')
const icons = path.join(tauri, 'icons')

const TILE = '#0b0b0b'
const TILE_RGB = [11, 11, 11]
const INK_RGB = [245, 245, 245]
const ICON = iconGrid()
const ICON_PATH = toPaths(ICON).ink

/**
 * The icon in the middle of a `size` square, `u` whole pixels to its unit.
 * `ground(x, y)` is how solid the tile is there, 0 to 1.
 */
function picture(size, u, ground) {
  const px = Buffer.alloc(size * size * 4)
  const at = (size - 14 * u) / 2
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = Math.floor((x - at) / u)
      const j = Math.floor((y - at) / u)
      const lit = i >= 0 && j >= 0 && i < 14 && j < 14 && ICON.b[j * 14 + i]
      const solid = lit ? 1 : ground(x, y)
      if (solid) px.set([...(lit ? INK_RGB : TILE_RGB), Math.round(solid * 255)], (y * size + x) * 4)
    }
  }
  return sharp(px, { raw: { width: size, height: size, channels: 4 } }).png({ compressionLevel: 9 }).toBuffer()
}

/** A dark tile with stepped corners, `steps` units of them, as Kryoto Desktop's icon has. */
const tile = (size, u, steps = size <= 48 ? 1 : 3) => {
  const edge = (v) => Math.floor(Math.min(v, size - 1 - v) / u)
  return picture(size, u, (x, y) => (edge(x) + edge(y) >= steps ? 1 : 0))
}
/** The tile as a circle, its edge covered by how much of the pixel is inside. */
const round = (size, u) => picture(size, u, (x, y) => Math.max(0, Math.min(1, size / 2 - Math.hypot(x + 0.5 - size / 2, y + 0.5 - size / 2) + 0.5)))

// An adaptive icon is cut from the middle 66 of its 108 units, and a launcher
// may cut a circle: 3 to the unit is 42 square, whose corners stay inside it.
const densities = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 }
for (const [name, scale] of Object.entries(densities)) {
  const dir = path.join(res, `mipmap-${name}`)
  mkdirSync(dir, { recursive: true })
  writeFileSync(path.join(dir, 'ic_launcher.png'), await tile(48 * scale, 2 * scale))
  writeFileSync(path.join(dir, 'ic_launcher_round.png'), await round(48 * scale, 2 * scale))
  writeFileSync(path.join(dir, 'ic_launcher_foreground.png'), await picture(108 * scale, Math.floor(3 * scale), () => 0))
}

const vector = (dp, viewport, unit) => {
  const at = (viewport - 14 * unit) / 2
  return `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android" android:width="${dp}dp" android:height="${dp}dp" android:viewportWidth="${viewport}" android:viewportHeight="${viewport}">
    <group android:translateX="${at}" android:translateY="${at}" android:scaleX="${unit}" android:scaleY="${unit}">
        <path android:fillColor="#FFFFFFFF" android:pathData="${ICON_PATH}" />
    </group>
</vector>
`
}
const drawable = path.join(res, 'drawable')
writeFileSync(path.join(drawable, 'ic_launcher_monochrome.xml'), vector(108, 108, 3))
// The status bar draws this as a flat white shape at 24dp, a unit clear all round.
writeFileSync(path.join(drawable, 'ic_notification.xml'), vector(24, 16, 1))

const adaptive = `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/ic_launcher_background" />
    <foreground android:drawable="@mipmap/ic_launcher_foreground" />
    <monochrome android:drawable="@drawable/ic_launcher_monochrome" />
</adaptive-icon>
`
const anydpi = path.join(res, 'mipmap-anydpi-v26')
mkdirSync(anydpi, { recursive: true })
writeFileSync(path.join(anydpi, 'ic_launcher.xml'), adaptive)
writeFileSync(path.join(anydpi, 'ic_launcher_round.xml'), adaptive)
writeFileSync(
  path.join(res, 'values', 'ic_launcher_background.xml'),
  `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">${TILE}</color>\n</resources>\n`,
)

/** A .ico of one PNG layer. */
const ico = (png, size) => {
  const head = Buffer.alloc(22)
  head.writeUInt16LE(1, 2)
  head.writeUInt16LE(1, 4)
  head.writeUInt8(size % 256, 6)
  head.writeUInt8(size % 256, 7)
  head.writeUInt16LE(1, 10)
  head.writeUInt16LE(32, 12)
  head.writeUInt32LE(png.length, 14)
  head.writeUInt32LE(head.length, 18)
  return Buffer.concat([head, png])
}
for (const [file, size, u] of [['32x32.png', 32, 2], ['128x128.png', 128, 5], ['128x128@2x.png', 256, 10], ['icon.png', 1024, 40]]) {
  writeFileSync(path.join(icons, file), await tile(size, u))
}
writeFileSync(path.join(icons, 'icon.ico'), ico(await tile(256, 10), 256))
console.log('Android icons written.')
