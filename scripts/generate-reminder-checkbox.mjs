// 作者：DBAA-LCT｜生成提醒勾选框图标
// SVG path and state dash patterns supplied by the user. Native mini-programs
// render the same path as a small sprite instead of embedding browser-only SVG.
import sharp from 'sharp'
import { mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
const directory = new URL('../miniprogram/assets/reminders/', import.meta.url)
await mkdir(directory, { recursive: true })
const path = 'M14,24 L21,31 L39.7428882,11.5937758 C35.2809627,6.53125861 30.0333333,4 24,4 C12.95,4 4,12.95 4,24 C4,35.05 12.95,44 24,44 C35.05,44 44,35.05 44,24 C44,19.3 42.5809627,15.1645919 39.7428882,11.5937758'
const size = 96, frames = 20
const red = [211, 69, 69], green = [101, 211, 69], white = [255, 255, 255]
const mix = (a, b, t) => `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(',')})`
const images = []
for (let frame = 0; frame < frames; frame++) {
  const progress = frame / (frames - 1), color = Math.min(1, progress / .1875)
  const gap = 200 + (162.6 - 200) * progress, dash = 158 + (28 - 158) * progress
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="-2 -2 48 48"><path d="${path}" transform="translate(-2 -2)" fill="${mix(white, green, color)}" stroke="${mix(red, white, color)}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round" stroke-dashoffset="162.6" stroke-dasharray="0 ${gap} ${dash} 134.6"/></svg>`
  images.push(await sharp(Buffer.from(svg)).png().toBuffer())
}
await sharp({ create: { width: size * frames, height: size, channels: 4, background: '#00000000' } })
  .composite(images.map((input, i) => ({ input, left: i * size, top: 0 }))).png()
  .toFile(fileURLToPath(new URL('checkbox.png', directory)))
for (const [name, index] of [['unchecked', 0], ['checked', frames - 1]]) {
  await sharp(images[index]).toFile(fileURLToPath(new URL(`${name}.png`, directory)))
}
