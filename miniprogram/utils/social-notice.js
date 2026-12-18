// 作者：DBAA-LCT｜个人模式公告存储逻辑
const { socialEnabled } = require('./social-mode')

// 本机只提醒一次：确认后写入标记；以后打开社交开关时不再展示。
const SOCIAL_NOTICE_KEY = 'social-notice:personal-mode'

function shouldShowSocialNotice() {
  if (socialEnabled()) return false
  try { return wx.getStorageSync(SOCIAL_NOTICE_KEY) !== true } catch (_) { return true }
}

function markSocialNoticeShown() {
  try { wx.setStorageSync(SOCIAL_NOTICE_KEY, true) } catch (_) {}
}

module.exports = { shouldShowSocialNotice, markSocialNoticeShown }
