// 作者：DBAA-LCT｜日程时间轴配色逻辑
// Light event palette from Dayflow's official website demo.
const colors = [
  { label: '蓝色', value: '#2563eb' }, { label: '天蓝', value: '#0ea5e9' },
  { label: '紫色', value: '#8b5cf6' }, { label: '橙色', value: '#f97316' },
  { label: '绿色', value: '#10b981' }, { label: '粉色', value: '#ec4899' },
  { label: '青色', value: '#14b8a6' }
]

const legacyColors = {
  '#d4dfff': '#2563eb', '#c8ebff': '#0ea5e9', '#e7d5ff': '#8b5cf6',
  '#ffdeb8': '#f97316', '#fff0b1': '#f97316',
  '#e1f8b8': '#10b981', '#caf7c6': '#10b981', '#c0fadb': '#10b981',
  '#ffd7df': '#ec4899', '#fad6fa': '#ec4899', '#ffd8ef': '#ec4899', '#baf6f0': '#14b8a6'
}

function calendarColor(value) {
  const normalized = typeof value === 'string' ? value.toLowerCase() : ''
  if (colors.some(color => color.value === normalized)) return normalized
  return /^#[0-9a-f]{6}$/.test(normalized) && legacyColors[normalized] || colors[0].value
}

function calendarColorStyle(value) {
  const color = calendarColor(value)
  return `--event-color:${color};--event-tint:${color}30`
}

module.exports = { colors, calendarColor, calendarColorStyle }
