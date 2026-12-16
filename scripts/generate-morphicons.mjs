// 作者：DBAA-LCT｜生成变形图标资源
import { mkdir, readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import sharp from 'sharp'
import { House, HouseHeart, ChartNoAxesColumn, ChartColumnIncreasing, UserRound, UserRoundCheck, Plus, Check, Pin, SquareCheckBig, SquareCheck } from 'lucide'
import { resampleIcon, buildPlan, allocOutputs, interpPolar, serialize } from 'morphicons'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const outputRoot = path.join(root, 'miniprogram', 'assets', 'morphicons')
const favoriteRoot = path.join(root, 'miniprogram', 'assets', 'icons')
const tabRoot = path.join(root, 'miniprogram', 'assets', 'tabs')
const frames = 12
const frameSize = 60
const spritePng = { palette: true, colours: 32, quality: 85, dither: 0, effort: 8 }
const colors = {
  inactive: [136, 136, 136],
  active: [36, 36, 36],
  white: [255, 255, 255],
  check: [36, 36, 36]
}

// The action assets use a shared 24×24 grid with path and circle elements.
async function readIcon(directory, name) {
  const svg = await readFile(path.join(root, 'miniprogram', 'assets', directory, `${name}.svg`), 'utf8')
  return Array.from(svg.matchAll(/<(path|circle)\b([^>]+)\/>/g), ([, tag, attributes]) => [
    tag, Object.fromEntries(Array.from(attributes.matchAll(/([\w-]+)="([^"]+)"/g), ([, key, value]) => [key, value]))
  ])
}

const actionIcons = await Promise.all([
  ['pencil', [91, 68, 126], [['path', { d: 'm13 4.5 4.8 3M5 20l4.6-1.8 9.5-11.3a2.8 2.8 0 0 0-4.3-3.6L5.3 14.6 5 20Z' }]]],
  ['minus-circle', [113, 109, 102], [['circle', { cx: 12, cy: 12, r: 7 }], ['path', { d: 'M9.5 12h5' }]]],
  ['trash', [163, 56, 56], [['path', { d: 'M3.5 5l16-2M8.5 4.4L8.2 1.8l6-.75.3 2.6M6 7l.8 12.1A2 2 0 0 0 8.8 21h6.4a2 2 0 0 0 2-1.9L18 7M10 11v6m4-6v6' }]]],
  ['invite', [36, 35, 31], [['circle', { cx: 9, cy: 7, r: 3.5 }], ['path', { d: 'M2.5 20v-2a4.5 4.5 0 0 1 4.5-4.5h4a4.5 4.5 0 0 1 4.5 4.5v2M19 6.5v7m-3.5-3.5h7' }]]],
  ['share', [36, 35, 31], [['circle', { cx: 19, cy: 5, r: 2.5 }], ['circle', { cx: 5, cy: 12, r: 2.5 }], ['circle', { cx: 19, cy: 19, r: 2.5 }], ['path', { d: 'm7.3 10.9 9.4-4.8m-9.4 7 9.4 4.8' }]]]
].map(async ([name, color, to]) => ({
  name, from: await readIcon('icons', name), to, fromColor: color, toColor: color, strokeWidth: 2.15
})))

const faces = await readIcon('emoji-picker', 'faces')
const openFaces = [['path', { d: faces[0][1].d.replace(
  'M8.46 14.78a4.5 4.5 0 0 0 7.07 0 .75.75 0 1 1 1.18.94 6 6 0 0 1-9.43 0 .75.75 0 1 1 1.18-.94',
  'M7.25 13.5h9.5c0 3-2 5-4.75 5s-4.75-2-4.75-5Z'
) }]]
const planOutline = ['rect', { x: 4, y: 4, width: 16, height: 16, rx: 4 }]
const planLines = ['path', { d: 'M13 9h4m-4 6h4' }]


const inkPath = d => ['path', { d }]
const todayOutline = inkPath('M19 12c0 3 .3 5-.6 6.8-1 1.7-8.9 1.4-12.8 1.1-1.2-.1-1.5-1.1-1.6-2.5L4 7c0-1.7.5-2.8 2.4-3l10.5-.2')
const todayMark = inkPath('m8.1 11.2 3.1 3.3 8.4-8.6')
const calendarOutline = inkPath('M7 5.6c2.7-.2 7.7-.3 10.2-.1 1.7.1 2.5 1 2.6 2.7.2 2.5.2 6 0 8.9-.1 1.7-1 2.7-2.7 2.8-2.8.2-7.6.2-10.1 0-1.8-.1-2.7-1-2.8-2.8-.2-2.6-.2-6 0-8.8.1-1.7 1-2.6 2.8-2.7Z')
const calendarBinding = inkPath('M8 3.7v3.1m8-3.1v3.1M4.5 10.2q7.5-.3 15 0')
const stats = inkPath('M5 19v-6 M12 19V9 M19 19V5')
const profileHead = inkPath('M7.9 8.1c0-2.4 1.6-4.4 4.2-4.3 2.7.1 4 1.7 4 4.1 0 2.5-1.8 4.4-4.1 4.3-2.2-.1-4.1-1.5-4.1-4.1z')
const profileBody = inkPath('M4.5 20c.2-3.3 3.4-5.4 7.5-5.3 4.2.1 7.2 2.1 7.6 5.3')
const profileCheck = inkPath('m15.8 15.8 2 2 3.7-4.3')

const icons = [
  { name: 'home', from: House, to: HouseHeart, fromColor: colors.inactive, toColor: colors.active },
  { name: 'calendar', from: [calendarOutline, calendarBinding, inkPath('M9.3 15.2h5.4')], to: [calendarOutline, calendarBinding, inkPath('m9 15.1 2.1 1.9 3.9-3.7')], fromColor: colors.inactive, toColor: colors.active, tabFallback: true, strokeWidth: 2.9 },
  { name: 'statistics', from: [stats], to: [inkPath('M5 19v-4 M12 19v-7 M19 19V9'), inkPath('m4 10 6-5 4 1 5-4')], fromColor: colors.inactive, toColor: colors.active, tabFallback: true, strokeWidth: 2.9 },
  { name: 'profile', from: [profileHead, profileBody], to: [profileHead, inkPath('M4.5 20q1-6 8-5.3'), profileCheck], fromColor: colors.inactive, toColor: colors.active, tabFallback: true, strokeWidth: 2.9 },
  { name: 'checkin', from: Plus, to: Check, fromColor: colors.white, toColor: colors.check },
  { name: 'pin', from: Pin, to: Pin, fromColor: colors.inactive, toColor: colors.active, fill: true },
  { name: 'today-tab', from: [['rect', { x: 4, y: 4, width: 16, height: 16, rx: 3 }]], to: [todayOutline, todayMark], fromColor: colors.inactive, toColor: colors.active, tabFallback: true, tabName: 'checkin-preview', strokeWidth: 2.9 },
  { name: 'plan-tab', from: [planOutline, planLines, ['path', { d: 'M7 9h3m-3 6h3' }]], to: [planOutline, planLines, ['path', { d: 'm6.5 9 1 1 2.5-2.5m-3.5 7.5 1 1 2.5-2.5' }]], fromColor: colors.inactive, toColor: colors.active },
  { name: 'faces', from: faces, to: openFaces, fromColor: [0, 0, 0], toColor: [0, 0, 0], solid: true },
  ...actionIcons
]

function rgb(from, to, progress) {
  return `rgb(${from.map((value, index) => Math.round(value + (to[index] - value) * progress)).join(',')})`
}

// Keep the supplied star silhouette; outline vs fill makes the state readable on light cards.
const favoritePath = 'M9.362,9.158c0,0-3.16,0.35-5.268,0.584c-0.19,0.023-0.358,0.15-0.421,0.343s0,0.394,0.14,0.521c1.566,1.429,3.919,3.569,3.919,3.569c-0.002,0-0.646,3.113-1.074,5.19c-0.036,0.188,0.032,0.387,0.196,0.506c0.163,0.119,0.373,0.121,0.538,0.028c1.844-1.048,4.606-2.624,4.606-2.624s2.763,1.576,4.604,2.625c0.168,0.092,0.378,0.09,0.541-0.029c0.164-0.119,0.232-0.318,0.195-0.505c-0.428-2.078-1.071-5.191-1.071-5.191s2.353-2.14,3.919-3.566c0.14-0.131,0.202-0.332,0.14-0.524s-0.23-0.319-0.42-0.341c-2.108-0.236-5.269-0.586-5.269-0.586s-1.31-2.898-2.183-4.83c-0.082-0.173-0.254-0.294-0.456-0.294s-0.375,0.122-0.453,0.294C10.671,6.26,9.362,9.158,9.362,9.158z'
await mkdir(favoriteRoot, { recursive: true })
for (const [name, fill, stroke] of [['favorite-off', 'none', '#716d66'], ['favorite-on', '#242424', '#242424']]) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 24 24"><path d="${favoritePath}" fill="${fill}" stroke="${stroke}" stroke-width="1.75" stroke-linejoin="round"/></svg>`
  await sharp(Buffer.from(svg)).png().toFile(path.join(favoriteRoot, `${name}.png`))
  console.log(`${name}: supplied star path`)
}

// The privacy control uses the two eye paths supplied for the checkbox.
const privacyPaths = {
  'eye-open': 'M288 32c-80.8 0-145.5 36.8-192.6 80.6C48.6 156 17.3 208 2.5 243.7c-3.3 7.9-3.3 16.7 0 24.6C17.3 304 48.6 356 95.4 399.4 142.5 443.2 207.2 480 288 480s145.5-36.8 192.6-80.6c46.8-43.5 78.1-95.4 93-131.1c3.3-7.9 3.3-16.7 0-24.6c-14.9-35.7-46.2-87.7-93-131.1C433.5 68.8 368.8 32 288 32zM144 256a144 144 0 1 1 288 0 144 144 0 1 1 -288 0zm144-64c0 35.3-28.7 64-64 64c-7.1 0-13.9-1.2-20.3-3.3c-5.5-1.8-11.9 1.6-11.7 7.4c.3 6.9 1.3 13.8 3.2 20.7c13.7 51.2 66.4 81.6 117.6 67.9s81.6-66.4 67.9-117.6c-11.1-41.5-47.8-69.4-88.6-71.1c-5.8-.2-9.2 6.1-7.4 11.7c2.1 6.4 3.3 13.2 3.3 20.3z',
  'eye-slash': 'M38.8 5.1C28.4-3.1 13.3-1.2 5.1 9.2S-1.2 34.7 9.2 42.9l592 464c10.4 8.2 25.5 6.3 33.7-4.1s6.3-25.5-4.1-33.7L525.6 386.7c39.6-40.6 66.4-86.1 79.9-118.4c3.3-7.9 3.3-16.7 0-24.6c-14.9-35.7-46.2-87.7-93-131.1C465.5 68.8 400.8 32 320 32c-68.2 0-125 26.3-169.3 60.8L38.8 5.1zM223.1 149.5C248.6 126.2 282.7 112 320 112c79.5 0 144 64.5 144 144c0 24.9-6.3 48.3-17.4 68.7L408 294.5c8.4-19.3 10.6-41.4 4.8-63.3c-11.1-41.5-47.8-69.4-88.6-71.1c-5.8-.2-9.2 6.1-7.4 11.7c2.1 6.4 3.3 13.2 3.3 20.3c0 10.2-2.4 19.8-6.6 28.3l-90.3-70.8zM373 389.9c-16.4 6.5-34.3 10.1-53 10.1c-79.5 0-144-64.5-144-144c0-6.9 .5-13.6 1.4-20.2L83.1 161.5C60.3 191.2 44 220.8 34.5 243.7c-3.3 7.9-3.3 16.7 0 24.6c14.9 35.7 46.2 87.7 93 131.1C174.5 443.2 239.2 480 320 480c47.8 0 89.9-12.9 126.2-32.5L373 389.9z'
}
for (const [name, d] of Object.entries(privacyPaths)) {
  const viewBox = name === 'eye-open' ? '0 0 576 512' : '0 0 640 512'
  const fill = name === 'eye-open' ? '#888888' : '#242424'
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120" viewBox="${viewBox}"><path d="${d}" fill="${fill}"/></svg>`
  await sharp(Buffer.from(svg)).png().toFile(path.join(favoriteRoot, `${name}.png`))
  console.log(`${name}: supplied eye path`)
}

for (const icon of icons) {
  await mkdir(outputRoot, { recursive: true })
  const plan = buildPlan(resampleIcon(icon.from), resampleIcon(icon.to))
  const result = allocOutputs(plan)
  const closed = plan.items.map(item => item.closed)
  const frameBuffers = []
  for (let index = 0; index < frames; index++) {
    const time = index / (frames - 1)
    const progress = 1 - Math.pow(1 - time, 3)
    interpPolar(plan, progress, result)
    const d = serialize(result, closed)
    const color = rgb(icon.fromColor, icon.toColor, time)
    const fill = icon.solid ? ` fill="${color}" fill-rule="evenodd"` : icon.fill ? ` fill="${color}" fill-opacity="${(time * 0.88).toFixed(2)}"` : ' fill="none"'
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${frameSize}" height="${frameSize}" viewBox="0 0 24 24"><path d="${d}"${fill} stroke="${icon.solid ? 'none' : color}" stroke-width="${icon.strokeWidth ?? 2.15}" stroke-linecap="round" stroke-linejoin="round"/></svg>`
    frameBuffers.push(await sharp(Buffer.from(svg)).png().toBuffer())
  }
  if (icon.tabFallback) {
    await sharp(frameBuffers[0]).png(spritePng).toFile(path.join(tabRoot, `${icon.tabName ?? icon.name}-888888.png`))
    await sharp(frameBuffers[frames - 1]).png(spritePng).toFile(path.join(tabRoot, `${icon.tabName ?? icon.name}-242424.png`))
  }
  await sharp({ create: { width: frameSize * frames, height: frameSize, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite(frameBuffers.map((input, index) => ({ input, left: frameSize * index, top: 0 })))
    .png(spritePng)
    .toFile(path.join(outputRoot, `${icon.name}.png`))
  console.log(`${icon.name}: ${frames} Morphicons frames in one sprite`)
}
