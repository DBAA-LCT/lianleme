// 作者：DBAA-LCT｜触觉反馈逻辑
// One light system haptic. Never fall back to a stronger or longer vibration.
function lightImpact() {
  if (typeof wx === 'undefined' || typeof wx.vibrateShort !== 'function') return
  try { wx.vibrateShort({ type: 'light', fail() {} }) } catch (error) {
    // Haptics are optional; device support must not interrupt the action.
  }
}

module.exports = { lightImpact }
