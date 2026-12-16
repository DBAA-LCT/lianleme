// 作者：DBAA-LCT｜同步待办图标资源
// Re-mirror the curated project icons from Microsoft Fluent Emoji at full resolution.
// The hosted copies under static/miniprogram/fluent-emoji/ were downscaled to
// 48-56px, but the orbit card renders them at ~132 device pixels, so they arrive blurry.
// Run: node scripts/mirror-fluent-project-icons.mjs
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import sharp from 'sharp'
import { icons, projectIconSource } from '../miniprogram/utils/project-icons.js'

const REVISION = '1ffb34c752ecf5d402f04cfb4b392c77f57c54bc'
const ROOT = `https://raw.githubusercontent.com/microsoft/fluentui-emoji/${REVISION}/assets`
const SIZE = 256
const TARGET_DIR = 'static/miniprogram/fluent-emoji'

// Upstream folder name and skin tone per glyph. Tone-less folders use 'Default'.
const folders = new Map([
  ['✨', ['Sparkles', 'Default']], ['📚', ['Books', 'Default']], ['📝', ['Memo', 'Default']],
  ['💻', ['Laptop', 'Default']], ['📅', ['Calendar', 'Default']], ['💼', ['Briefcase', 'Default']],
  ['💧', ['Droplet', 'Default']], ['🍚', ['Cooked rice', 'Default']], ['🥗', ['Green salad', 'Default']],
  ['🍎', ['Red apple', 'Default']], ['🥛', ['Glass of milk', 'Default']], ['☕', ['Hot beverage', 'Default']],
  ['🌙', ['Crescent moon', 'Default']], ['☀', ['Sun', 'Default']], ['⏰', ['Alarm clock', 'Default']],
  ['🦷', ['Tooth', 'Default']], ['🧴', ['Lotion bottle', 'Default']], ['🎨', ['Artist palette', 'Default']],
  ['🎵', ['Musical note', 'Default']], ['📷', ['Camera', 'Default']], ['🎮', ['Video game', 'Default']],
  ['🪴', ['Potted plant', 'Default']], ['🧩', ['Puzzle piece', 'Default']], ['🧹', ['Broom', 'Default']],
  ['🧺', ['Basket', 'Default']], ['🛒', ['Shopping cart', 'Default']], ['💰', ['Money bag', 'Default']],
  ['🧼', ['Soap', 'Default']],
  ['💪', ['Flexed biceps', 'Light']], ['🏃', ['Person running', 'Light']], ['🚶', ['Person walking', 'Light']],
  ['🚴', ['Person biking', 'Light']], ['🏊', ['Person swimming', 'Light']],
  ['🧘', ['Person in lotus position', 'Light']], ['✍', ['Writing hand', 'Light']],
  ['🛌', ['Person in bed', 'Light']]
])

const snake = name => name.toLowerCase().replace(/ /g, '_')
const stripTone = glyph => glyph.replace(/[\uFE0E\uFE0F]|[\u{1F3FB}-\u{1F3FF}]/gu, '')

function sourcePath(glyph) {
  const entry = folders.get(stripTone(glyph))
  if (!entry) throw new Error(`no Fluent folder recorded for ${glyph}`)
  const [folder, tone] = entry
  const file = `${snake(folder)}_3d${tone === 'Default' ? '' : `_${tone.toLowerCase()}`}.png`
  return tone === 'Default' ? `${ROOT}/${folder}/3D/${file}` : `${ROOT}/${folder}/${tone}/3D/${file}`
}

async function get(url, attempt = 1) {
  const response = await fetch(url).catch(error => {
    if (attempt >= 4) throw error
    return new Promise(resolve => setTimeout(() => resolve(get(url, attempt + 1)), 400 * attempt))
  })
  if (response.status === 404) throw new Error(`missing upstream asset: ${url}`)
  if (!response.ok) {
    if (attempt >= 4) throw new Error(`${response.status} for ${url}`)
    await new Promise(resolve => setTimeout(resolve, 400 * attempt))
    return get(url, attempt + 1)
  }
  return Buffer.from(await response.arrayBuffer())
}

await mkdir(TARGET_DIR, { recursive: true })
const wanted = []
for (const value of icons.keys()) {
  const source = projectIconSource(value)
  // ⬚ resolves through the ink-icon fallback and is not a Fluent asset.
  if (!source.includes('/fluent-emoji/')) continue
  wanted.push([value, source.split('/fluent-emoji/')[1]])
}

const lines = []
let failed = 0
let bytes = 0
let next = 0
async function worker() {
  while (next < wanted.length) {
    const [value, filename] = wanted[next++]
    try {
      const upstream = await get(sourcePath(value))
      const png = await sharp(upstream).resize(SIZE, SIZE, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
        .png({ compressionLevel: 9, effort: 8 }).toBuffer()
      const meta = await sharp(png).metadata()
      if (meta.width !== SIZE || meta.channels !== 4) throw new Error(`${filename}: ${meta.width}px ch${meta.channels}`)
      await writeFile(join(TARGET_DIR, filename), png)
      bytes += png.length
      lines.push(`${value} ${filename} ${(upstream.length / 1024).toFixed(0)}K -> ${meta.width}x${meta.height} ${(png.length / 1024).toFixed(1)}K`)
    } catch (error) {
      failed++
      console.error(`FAIL ${value} ${filename}: ${error.message}`)
    }
  }
}
await Promise.all(Array.from({ length: 3 }, worker))
console.log(lines.sort().join('\n'))
console.log(`${lines.length} mirrored at ${SIZE}px, ${failed} failed, ${(bytes / 1024).toFixed(0)}KB total`)
process.exit(failed ? 1 : 0)
