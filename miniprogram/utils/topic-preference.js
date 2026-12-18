// 作者：DBAA-LCT｜话题偏好逻辑
const { socialEnabled } = require('./social-mode')
const TOPIC_KEY = 'display:today-topic'

function showsTodayTopic() {
  // 今日话题是公开互动能力，个人模式下不展示入口也不请求话题数据。
  if (!socialEnabled()) return false
  try { return wx.getStorageSync(TOPIC_KEY) !== false }
  catch (_) { return true }
}

function setShowsTodayTopic(value) {
  wx.setStorageSync(TOPIC_KEY, value)
}

module.exports = { showsTodayTopic, setShowsTodayTopic }
