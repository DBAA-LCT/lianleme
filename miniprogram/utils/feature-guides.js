// 作者：DBAA-LCT｜功能引导逻辑
const bundledVersion = require('./release-notes-version')
const releaseNotesTargets = new Set(['releaseNotes', 'about', '/pages/profile/profile'])
const seenForSession = new Set()
const listeners = new Set()

function storageKey() {
  let version = bundledVersion
  try { version = wx.getAccountInfoSync()?.miniProgram?.version || bundledVersion }
  catch (_) {}
  return `feature-guide:seen:releaseNotes:${version}`
}

function isUnseen(key) {
  if (seenForSession.has(key)) return false
  try { return wx.getStorageSync(key) !== true }
  catch (_) { return true }
}

function hasFeatureDot(target) {
  return releaseNotesTargets.has(target) && isUnseen(storageKey())
}

function markReleaseNotesSeen() {
  const key = storageKey()
  if (!isUnseen(key)) return
  try { wx.setStorageSync(key, true) }
  catch (_) { seenForSession.add(key) }
  for (const listener of listeners) listener()
}

function subscribeFeatureDots(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

module.exports = { hasFeatureDot, markReleaseNotesSeen, subscribeFeatureDots }
