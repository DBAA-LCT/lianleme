// 作者：DBAA-LCT｜表盘偏好逻辑
const NIUMA_CLOCK_LINK_KEY = 'display:niuma-clock-link'

function isNiumaClockLinkEnabled() {
  try { return wx.getStorageSync(NIUMA_CLOCK_LINK_KEY) !== false }
  catch (_) { return true }
}

function setNiumaClockLinkEnabled(enabled) {
  wx.setStorageSync(NIUMA_CLOCK_LINK_KEY, enabled)
}

module.exports = { isNiumaClockLinkEnabled, setNiumaClockLinkEnabled }
