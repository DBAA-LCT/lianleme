// 作者：DBAA-LCT｜统计偏好逻辑
const KEY = 'statistics:default-view'
let pendingEntry
const statisticsViews = [
  { mode: 'date', label: '日期统计' },
  { mode: 'project', label: '待办统计' }
]

function statisticsDefaultView() {
  try {
    if (wx.getStorageSync(KEY) === 'project') return 'project'
  } catch (_) {}
  return 'date'
}

function setStatisticsDefaultView(mode) {
  wx.setStorageSync(KEY, mode)
}

// The combined and date-only views share a native tab route.
function queueStatisticsEntry(mode, expires) {
  const request = { mode, expires }
  pendingEntry = request
  return () => { if (pendingEntry === request) pendingEntry = undefined }
}

function takeStatisticsEntry() {
  const mode = pendingEntry?.expires >= Date.now() ? pendingEntry.mode : undefined
  pendingEntry = undefined
  return mode
}

module.exports = { statisticsViews, statisticsDefaultView, setStatisticsDefaultView, queueStatisticsEntry, takeStatisticsEntry }
