// 作者：DBAA-LCT｜随笔偏好逻辑
const KEY = 'checkin:open-note-after-success'

function opensNoteAfterCheckin() {
  try { return wx.getStorageSync(KEY) === true }
  catch (_) { return false }
}

function setOpensNoteAfterCheckin(value) {
  wx.setStorageSync(KEY, value)
}

module.exports = { opensNoteAfterCheckin, setOpensNoteAfterCheckin }
