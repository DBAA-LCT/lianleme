// 作者：DBAA-LCT｜待办图标逻辑
const { publicAsset } = require('./public-asset')

const UNSET_ICON = '⬚'

const normalizeIcon = value => value.replace(/[\uFE0E\uFE0F]|\uD83C[\uDFFB-\uDFFF]/g, '')
// Pastel backgrounds for the project illustrations.
const iconBackgrounds = new Map([
  ['#E1DFFC', '📚 🌙 🛌 🎮'],
  ['#FFF0C9', '☀️ 💰 ✨ 📅'],
  ['#FFDDE0', '🍎 ⏰ 🍚'],
  ['#D9EFFF', '💧 💻 🏊 🦷'],
  ['#D9F2E1', '🏃 🚴 🥗 🪴'],
  ['#FFE3D1', '💪 💼 ☕ 🧺'],
  ['#F8DFEE', '🎨 🎵 🧴 ✍'],
  ['#E5F2D5', '🧘 🚶 🧩 🧹'],
  ['#D4F1ED', '📷 🛒 🧼 📝 🥛'],
].flatMap(([color, glyphs]) => glyphs.split(' ').map(glyph => [glyph, color])))

function projectIconBackground(value) {
  return iconBackgrounds.get(normalizeIcon(value || '')) || '#FFF0C9'
}

const notionIllustrations = new Map([
  ['📚', 'reading'],
  ['🚶', 'walking'],
  ['🚴', 'cycling'],
  ['🧘', 'meditating'],
  ['💻', 'computer'],
  ['✍', 'writing'],
  ['📅', 'calendar'],
  ['📝', 'notes'],
  ['💧', 'water'],
  ['🥗', 'salad'],
  ['☕', 'coffee'],
  ['🌙', 'moon'],
  ['☀', 'sun'],
  ['⏰', 'clock'],
  ['🎨', 'paint'],
  ['🎵', 'music'],
  ['📷', 'camera'],
  ['🎮', 'gaming'],
  ['🪴', 'plant'],
  ['🧩', 'puzzle'],
  ['🧹', 'sweeping'],
  ['🛒', 'shopping'],
  ['💰', 'savings'],
  ['🧼', 'cleaning'],
  ['✨', 'star'],
])

const iconGroups = [
  ['通用', [[UNSET_ICON, '未设置图标'], ['✨', '其他']]],
  ['运动', [['💪🏻', '锻炼'], ['🏃🏻', '跑步'], ['🚶🏻', '散步'], ['🚴🏻', '骑行'], ['🏊🏻', '游泳'], ['🧘🏻', '瑜伽']]],
  ['学习与工作', [['📚', '读书'], ['📝', '笔记'], ['💻', '电脑'], ['✍🏻', '写字'], ['📅', '规划'], ['💼', '工作']]],
  ['饮食与补水', [['💧', '喝水'], ['🍚', '饮食'], ['🥗', '轻食'], ['🍎', '水果'], ['🥛', '牛奶'], ['☕', '咖啡']]],
  ['作息与健康', [['🌙', '早睡'], ['☀️', '早起'], ['⏰', '准时'], ['🛌🏻', '睡眠'], ['🦷', '刷牙'], ['🧴', '护理']]],
  ['兴趣', [['🎨', '绘画'], ['🎵', '音乐'], ['📷', '摄影'], ['🎮', '游戏'], ['🪴', '养植物'], ['🧩', '拼图']]],
  ['生活', [['🧹', '打扫'], ['🧺', '洗衣'], ['🛒', '购物'], ['💰', '记账'], ['🧼', '清洁']]]
].map(([title, entries]) => ({ title, items: entries.map(([value, label]) => ({ value, label })) }))
const icons = new Map(iconGroups.flatMap(group => group.items.map(item => [item.value, item])))
const suggestedEmoji = [UNSET_ICON, ...'💪🏻 🏃🏻 📚 💧 🌙 🍚 🧘🏻 ☀️ 🎨 🎵 🪴'.split(' ')].map(value => icons.get(value))

const inkIcons = new Map(Array.from(icons.keys(), value => {
  const glyph = normalizeIcon(value)
  const code = Array.from(glyph, char => char.codePointAt(0).toString(16)).join('-')
  return [glyph, publicAsset('project-icons/' + code + '.png')]
}))

function projectIconSource(value) {
  if (!value || value === '✓') return ''
  const glyph = normalizeIcon(value)
  const illustration = notionIllustrations.get(glyph)
  if (illustration) return publicAsset('notion-projects/' + illustration + '.png')
  return inkIcons.get(glyph) || inkIcons.get('✨')
}

const completionMotions = new Map([
  ['⬚', { name: 'finish', accent: '✧' }],
  ['✨', { name: 'twinkle', accent: '✦' }],
  ['💪', { name: 'lift', accent: '' }],
  ['🏃', { name: 'flag', accent: '' }],
  ['🚶', { name: 'step', accent: '' }],
  ['🚴', { name: 'wheel', accent: '' }],
  ['🏊', { name: 'float', accent: '≈' }],
  ['🧘', { name: 'breathe', accent: '' }],
  ['📚', { name: 'bookmark', accent: '', strip: publicAsset('completed-projects/bookmark-action.png') }],
  ['📝', { name: 'note', accent: '', strip: publicAsset('completed-projects/note-action.png') }],
  ['💻', { name: 'typing', accent: '', strip: publicAsset('completed-projects/typing-action.png') }],
  ['✍', { name: 'write', accent: '', strip: publicAsset('completed-projects/write-action.png') }],
  ['📅', { name: 'calendar', accent: '' }],
  ['💼', { name: 'typing', accent: '', strip: publicAsset('completed-projects/typing-action.png') }],
  ['💧', { name: 'sip', accent: 'drop' }],
  ['🍚', { name: 'bowl', accent: '' }],
  ['🥗', { name: 'toss', accent: '' }],
  ['🍎', { name: 'bite', accent: '' }],
  ['🥛', { name: 'milk', accent: '' }],
  ['☕', { name: 'brew', accent: '♨' }],
  ['🌙', { name: 'night', accent: 'z' }],
  ['☀', { name: 'sunrise', accent: '' }],
  ['⏰', { name: 'ring', accent: '' }],
  ['🛌', { name: 'sleep', accent: 'z' }],
  ['🦷', { name: 'brush', accent: '✧' }],
  ['🧴', { name: 'care', accent: 'drop' }],
  ['🎨', { name: 'paint', accent: '' }],
  ['🎵', { name: 'listen', accent: '♪' }],
  ['📷', { name: 'shutter', accent: '', strip: publicAsset('completed-projects/shutter-action.png') }],
  ['🎮', { name: 'trophy', accent: '✧' }],
  ['🪴', { name: 'sprout', accent: '', strip: publicAsset('completed-projects/sprout-action.png') }],
  ['🧩', { name: 'fit', accent: '' }],
  ['🧹', { name: 'sweep', accent: '' }],
  ['🧺', { name: 'fold', accent: '', strip: publicAsset('completed-projects/fold-action.png') }],
  ['🛒', { name: 'carry', accent: '', strip: publicAsset('completed-projects/carry-action.png') }],
  ['💰', { name: 'save', accent: '', strip: publicAsset('completed-projects/save-action.png') }],
  ['🧼', { name: 'wash', accent: 'bubble' }],
])

function projectCompletionMotion(value) {
  return completionMotions.get(normalizeIcon(value || '')) || completionMotions.get('✨')
}

function completedProjectIcon(value) {
  const glyph = normalizeIcon(value || '')
  const filename = inkIcons.get(glyph) || inkIcons.get('✨')
  return filename.replace('/project-icons/', '/completed-projects/')
}

for (const item of icons.values()) {
  item.src = projectIconSource(item.value)
  item.tint = projectIconBackground(item.value)
}

module.exports = { UNSET_ICON, normalizeIcon, iconGroups, icons, suggestedEmoji, projectIconSource, projectIconBackground, completedProjectIcon, projectCompletionMotion }
