// 作者：DBAA-LCT｜话题偏好逻辑
const TOPIC_KEY = 'display:today-topic'

function showsTodayTopic() {
  try { return wx.getStorageSync(TOPIC_KEY) !== false }
  catch (_) { return true }
}

function setShowsTodayTopic(value) {
  wx.setStorageSync(TOPIC_KEY, value)
}

module.exports = { showsTodayTopic, setShowsTodayTopic }
