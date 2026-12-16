// 作者：DBAA-LCT｜表情资源逻辑
const groups = require('./fluent-emoji-catalog')

const { publicAsset } = require('./public-asset')
const bundledRoot = publicAsset('fluent-emoji/')
const staticRoot = 'https://raw.githubusercontent.com/microsoft/fluentui-emoji/1ffb34c752ecf5d402f04cfb4b392c77f57c54bc/assets/'
const animatedRoot = 'https://media.githubusercontent.com/media/microsoft/fluentui-emoji-animated/daa0365c09795789ed2bc6e8b228c97736cb6669/assets/'
const local = {
  '💪': 'flexed-biceps', '🏃': 'person-running', '🧘': 'person-in-lotus-position',
  '😊': 'smiling-face-with-smiling-eyes', '😞': 'disappointed-face'
}
const bundledFaces = new Set(('😃 😀 😄 😁 😆 😅 🤣 😂 🙂 🙃 😉 😇 😍 🤩 😘 😗 😚 😙 😋 ' +
  '😎 😌 😴 🤔 😮 😭 😤').split(' '))
const bundledPeople = new Set('💪🏻 🏃🏻 🚶🏻 🧘🏻 ✍🏻 🛌🏻'.split(' '))
const tones = ['', '浅肤色', '中浅肤色', '中等肤色', '中深肤色', '深肤色']
const toneFolders = ['', 'Light', 'Medium-Light', 'Medium', 'Medium-Dark', 'Dark']
const key = value => value.replace(/\uFE0F/g, '')
const emojiBase = value => key(value).replace(/\uD83C[\uDFFB-\uDFFF]/g, '')
const encodePath = path => path.split('/').map(encodeURIComponent).join('/')
const catalog = new Map()
const glyphBySource = new Map()
let trie

function staticPath(folder, path, tone) {
  if (typeof path !== 'number') return path
  const skin = path === 2 ? 'Default' : toneFolders[tone]
  const directory = skin ? folder + '/' + skin : folder
  const suffix = skin ? '_' + skin.toLowerCase() : ''
  return directory + '/3D/' + folder.toLowerCase().replace(/ /g, '_') + '_3d' + suffix + '.png'
}

function addEmoji(group, english, [value, label, staticFile, animation, tone]) {
  const code = key(value)
  const path = staticPath(english, staticFile, tone)
  const animationPath = animation === 1 ? path.replace('/3D/', '/animated/').replace('_3d', '_animated') : animation
  const motion = animationPath ? animatedRoot + encodePath(animationPath) : ''
  const remote = path ? staticRoot + encodePath(path) : ''
  const faceFile = bundledFaces.has(code) ? 'face-' + code.codePointAt(0).toString(16) : ''
  const projectFile = bundledPeople.has(code)
    ? 'module-' + Array.from(code, char => char.codePointAt(0).toString(16)).join('-') : ''
  const localFile = local[code] || faceFile || projectFile
  catalog.set(code, {
    value, group,
    label: (label || english) + (tone && !(label || '').includes('肤色') ? ' · ' + tones[tone] : ''),
    src: localFile ? bundledRoot + localFile + '.png' : remote,
    motion, remote
  })
  if (localFile) glyphBySource.set(bundledRoot + localFile + '.png', value)
  if (remote) glyphBySource.set(remote, value)
  if (motion) glyphBySource.set(motion, value)
}

for (const [group, folders] of groups) {
  for (const [english, rows] of folders) {
    for (const row of rows) addEmoji(group, english, row)
  }
}

const lightTone = /\uD83C\uDFFB/
const otherTones = /\uD83C[\uDFFC-\uDFFF]/
const allEmoji = Array.from(catalog.values())
const lightVariants = new Set(allEmoji.filter(({ value }) =>
  lightTone.test(value) && !otherTones.test(value)).map(({ value }) => emojiBase(value)))
const selectableEmoji = allEmoji.filter(({ value, group, src }) =>
  src && group !== '旗帜' && group !== '符号' && !otherTones.test(value) &&
  (lightTone.test(value) || !lightVariants.has(emojiBase(value))))

function editorImage(value) {
  const item = catalog.get(key(value))
  return item && item.remote
}

function editorDelta(value) {
  const ops = splitEmoji(value).map(part => part.src
    ? { insert: { image: editorImage(part.text) }, attributes: { width: '18px', height: '18px', alt: part.text } }
    : { insert: part.text })
  ops.push({ insert: '\n' })
  return { ops }
}

function editorText(delta) {
  return delta.ops.map(({ insert, attributes }) => {
    if (typeof insert === 'string') return insert
    const value = insert && glyphBySource.get(insert.image)
    const alt = attributes && attributes.alt
    return value && typeof alt === 'string' && key(alt) === key(value) ? alt : value || ''
  }).join('').replace(/\n$/, '')
}

function emojiTrie() {
  const root = Object.create(null)
  catalog.forEach((item, code) => {
    let branch = root
    for (let i = 0; i < code.length; i++) {
      const unit = code[i]
      if (!branch[unit]) branch[unit] = Object.create(null)
      branch = branch[unit]
    }
    branch.item = item
  })
  return root
}

function splitEmoji(value) {
  if (!value) return []
  if (!trie) trie = emojiTrie()
  const parts = []
  let end = 0
  const continuation = /^(?:\uFE0E|\uFE0F|\u200D|\u20E3|\uD83C[\uDFFB-\uDFFF]|\uDB40[\uDC20-\uDC7F])/
  for (let start = 0; start < value.length; start++) {
    if (value[start - 1] === '\u200D') continue
    let branch = trie
    let match
    let stop
    // Prefer the longest supported sequence, including a variation selector when present.
    for (let cursor = start; (branch = branch[value[cursor]]);) {
      cursor += value[cursor + 1] === '\uFE0F' ? 2 : 1
      if (branch.item && !continuation.test(value.slice(cursor, cursor + 2))) {
        match = branch.item
        stop = cursor
      }
    }
    if (!match) continue
    if (start > end) parts.push({ offset: end, text: value.slice(end, start) })
    parts.push({ offset: start, text: value.slice(start, stop), src: match.src, motion: match.motion })
    end = stop
    start = stop - 1
  }
  if (end < value.length) parts.push({ offset: end, text: value.slice(end) })
  return parts
}

module.exports = { splitEmoji, selectableEmoji, emojiBase, editorDelta, editorText, editorImage }
