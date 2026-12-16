// 作者：DBAA-LCT｜生成额度卡片纹理
import sharp from 'sharp'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'

const destination = fileURLToPath(new URL('../miniprogram/assets/card-textures/', import.meta.url))
const size = 320
const steps = (count, draw) => Array.from({ length: count }, (_, index) => draw(index)).join('')
const coord = (x, y) => `${x.toFixed(1)},${y.toFixed(1)}`
const path = (count, point, close = false) =>
  `<path d="M${steps(count, index => `${index ? ' L' : ''}${point(index)}`)}${close ? ' Z' : ''}"/>`

const patterns = [
  steps(72, line => path(51, step => {
    const radius = step * 5
    const angle = line * Math.PI / 36 + .15 * Math.sin(radius / 48 + line * .15)
    return coord(151 + radius * Math.cos(angle), 154 + radius * Math.sin(angle))
  })),
  steps(33, line => path(96, step => {
    const angle = step * Math.PI / 48
    const radius = 16 + line * 10 + 4 * Math.sin(angle * 4 + line * .19) + 3 * Math.cos(angle * 7)
    return coord(160 + radius * Math.cos(angle), 160 + radius * Math.sin(angle))
  }, true)),
  steps(35, line => path(65, step => {
    const x = step * 5
    return coord(x, line * 10 - 10 + 9 * Math.sin(x / 54 + line * .22))
  })),
  steps(18, column => steps(18, row =>
    `<circle cx="${8 + column * 18}" cy="${8 + row * 18}" r="1.65" fill="white" stroke="none"/>`)),
  steps(11, line => {
    const span = 45 + line * 14
    const depth = 17 + line * 6
    const lens = `<path d="M${160 - span},160 Q160,${160 - depth} ${160 + span},160 Q160,${160 + depth} ${160 - span},160 Z"/>`
    return `${lens}<g transform="rotate(90 160 160)">${lens}</g>`
  })
]

for (const [index, pattern] of patterns.entries()) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">
    <defs><radialGradient id="fade"><stop stop-color="white" stop-opacity=".07"/>
      <stop offset=".35" stop-color="white" stop-opacity=".12"/><stop offset="1" stop-color="white"/>
    </radialGradient><mask id="edges"><rect width="100%" height="100%" fill="url(#fade)"/></mask></defs>
    <g fill="none" stroke="white" stroke-width=".8" opacity=".3" mask="url(#edges)">${pattern}</g></svg>`
  await sharp(Buffer.from(svg)).resize(208).png({ palette: true, colours: 5, dither: 0, effort: 10 })
    .toFile(join(destination, `quota-pattern-${index + 1}.png`))
}

const grainSize = 80
const grain = Buffer.alloc(grainSize * grainSize * 4)
let random = 928371
for (let index = 0; index < grain.length; index += 4) {
  random ^= random << 13
  random ^= random >>> 17
  random ^= random << 5
  const offset = Math.round(((random & 255) - 128) * .32)
  grain.fill(offset < 0 ? 0 : 255, index, index + 3)
  grain[index + 3] = Math.abs(offset)
}
await sharp(grain, { raw: { width: grainSize, height: grainSize, channels: 4 } })
  .png({ palette: true, colours: 5, dither: 0, effort: 10 }).toFile(join(destination, 'quota-grain.png'))
