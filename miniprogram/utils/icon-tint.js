// 作者：DBAA-LCT｜图标着色逻辑
const { normalizeIcon } = require('./project-icons')
// Light project colors in hue order, starting at red.
const PROJECT_TINTS = [
  '#FFD7DF', '#FFDEB8', '#FFF0B1', '#E1F8B8',
  '#CAF7C6', '#C0FADB', '#BAF6F0', '#C8EBFF',
  '#D4DFFF', '#E7D5FF', '#FAD6FA', '#FFD8EF',
]

// Preset hues sampled from the historical project artwork with the old Canvas algorithm.
const PROJECT_ICON_TINTS = new Map([
  ['#FFDEB8', '✨ 💪 🏃 🚶 🧘 🌙 ☀ 🧺 💰'],
  ['#FFD7DF', '🚴 📝 ✍ 🍎 ☕ ⏰ 🧴 🎨 🧹'],
  ['#C8EBFF', '🏊 📚 📅 💧 🥛 🛌 🛒'],
  ['#BAF6F0', '💻'],
  ['#FFD8EF', '💼 🍚 🧼'],
  ['#E1F8B8', '🥗 🪴'],
  ['#E7D5FF', '🦷 🎵 📷 🎮'],
  ['#FFF0B1', '🧩'],
].flatMap(([color, glyphs]) => glyphs.split(' ').map(glyph => [glyph, color])))

function tint(rgb) {
  const [red, green, blue] = rgb
  if (Math.max(...rgb) - Math.min(...rgb) < 12) return '#F1EFEB'
  const angle = Math.atan2(Math.sqrt(3) * (green - blue), 2 * red - green - blue)
  const index = (Math.round(angle * 6 / Math.PI) + 12) % 12
  return PROJECT_TINTS[index]
}

function fallbackTint(color) {
  if (!/^#[0-9a-f]{6}$/i.test(color || '')) return '#F1EFEB'
  return tint([1, 3, 5].map(offset => parseInt(color.slice(offset, offset + 2), 16)))
}

function projectTint(emoji, color) {
  return PROJECT_ICON_TINTS.get(normalizeIcon(emoji || '')) || fallbackTint(color)
}

module.exports = { projectTint }
