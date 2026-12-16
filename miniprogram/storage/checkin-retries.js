// 作者：DBAA-LCT｜按用户、待办、日期和计时结束时刻复用重复打卡请求编号
function repeatSubmission(submissions, userId, body) {
  const date = body.repeat_date
  const attempt = body.timed_ended_at || 'manual'
  const key =
    'repeat-checkin:' + userId + ':' + body.project_id + (body.timed_ended_at ? ':timed' : '')
  // 保留原键名，升级或重新打开页面后仍可安全重试未确认的提交。
  let pending = submissions[key]
  try {
    pending ||= wx.getStorageSync(key)
  } catch (_) {}
  if (pending?.date !== date || pending.attempt !== attempt) {
    pending = {
      date,
      attempt,
      id: Date.now().toString(36) + '-' + Math.random().toString(36).slice(2).padEnd(12, '0')
    }
  }
  submissions[key] = pending
  try {
    wx.setStorageSync(key, pending)
  } catch (_) {}
  return {
    id: pending.id,
    clear() {
      // 页面重开后，同一待办可能已经开始下一次计时。迟到的响应只能清除自己的编号。
      if (submissions[key]?.id === pending.id) delete submissions[key]
      try {
        if (wx.getStorageSync(key)?.id === pending.id) wx.removeStorageSync(key)
      } catch (_) {}
    }
  }
}

module.exports = { repeatSubmission }
