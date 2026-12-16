// 作者：DBAA-LCT｜默认头像逻辑
const { API_BASE } = require('../config')

const DEFAULT_AVATARS = [
  '/static/avatars/painting-1.jpg',
  '/static/avatars/painting-2.jpg',
  '/static/avatars/painting-3.jpg',
  '/static/avatars/painting-4.jpg',
  '/static/avatars/painting-5.jpg'
]

function defaultAvatarPathFor(user) {
  const seed = String(user?.id || user?.nickname || '').trim() || '我'
  let hash = 2166136261
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return DEFAULT_AVATARS[(hash >>> 0) % DEFAULT_AVATARS.length]
}

function defaultAvatarFor(user) {
  return API_BASE + defaultAvatarPathFor(user)
}

function avatarInitial(nickname) {
  const name = String(nickname || '').trim() || '我'
  return Array.from(name).slice(0, 2).join('').toUpperCase()
}

module.exports = { defaultAvatarFor, defaultAvatarPathFor, avatarInitial }
