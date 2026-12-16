// 作者：DBAA-LCT｜动效偏好逻辑
const MOTION_KEY = 'display:reduce-motion'

function appReducesMotion() {
  try { return wx.getStorageSync(MOTION_KEY) === true }
  catch (_) { return false }
}

function setAppReducesMotion(value) {
  wx.setStorageSync(MOTION_KEY, value)
}

function prefersReducedMotion() {
  if (appReducesMotion()) return true
  try { return wx.getAccessibilityInfo?.()?.reduceMotionEnabled === true }
  catch (_) { return false }
}

module.exports = { prefersReducedMotion, appReducesMotion, setAppReducesMotion }
