// 作者：DBAA-LCT｜打卡计时逻辑
const { beijingTodayKey } = require('./habit-calendar')
const MAX_SECONDS = 86400

function elapsedSeconds(timer, now = Date.now()) {
  return Math.max(0, Math.floor(((timer.stoppedAt || now) - timer.startedAt) / 1000))
}

function clockText(seconds) {
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map(value => String(value).padStart(2, '0')).join(':')
}

const checkinTimer = {
  restoreCheckinTimer(userId) {
    if (!userId) return
    const key = 'checkin-timer:' + userId
    if (key !== this.timerStorageKey) {
      this.timerStorageKey = key
      let timer
      try { timer = wx.getStorageSync(key) } catch (_) {}
      const valid = timer && typeof timer.id === 'string' && Number.isFinite(timer.startedAt)
        && timer.startedAt > 0 && (!timer.stoppedAt || Number.isFinite(timer.stoppedAt))
      this.setData({ checkinTimer: valid ? timer : null })
    }
    this.syncTimerClock()
  },
  setCheckinTimer(timer) {
    if (this.timerStorageKey) {
      try {
        if (timer) wx.setStorageSync(this.timerStorageKey, timer)
        else wx.removeStorageSync(this.timerStorageKey)
      } catch (_) {}
    }
    this.setData({ checkinTimer: timer })
    this.syncTimerClock()
  },
  pauseTimerClock() {
    clearInterval(this.timerInterval)
    this.timerInterval = null
  },
  syncTimerClock() {
    this.pauseTimerClock()
    const timer = this.data.checkinTimer
    if (!timer || this.visible === false) return
    const update = () => {
      const text = clockText(elapsedSeconds(timer))
      if (text !== this.data.timerText) this.setData({ timerText: text })
    }
    update()
    if (!timer.stoppedAt) this.timerInterval = setInterval(update, 250)
  },
  startCheckinTimer(event) {
    const { activeCard, checkinTimer: timer, actionBusy, switching, undoing, refreshing } = this.data
    const item = activeCard[0]
    const repeat = event?.detail?.repeat === true
    if (!item || timer || actionBusy || switching || undoing || refreshing ||
        (repeat ? !item.checked_today || item.isGuide || item.my_checkin?.skipped : item.checked_today)) return
    this.setCheckinTimer({ id: item.id, startedAt: Date.now(), ...(repeat ? { repeat } : {}) })
  },
  cancelCheckinTimer() {
    const timer = this.data.checkinTimer
    if (!timer || this.data.actionBusy) return
    wx.showModal({ title: '取消计时？', content: '这段计时将不会计入打卡。',
      confirmText: '确认取消', cancelText: '继续计时', success: ({ confirm }) => {
        if (confirm && this.data.checkinTimer === timer && !this.data.actionBusy) this.setCheckinTimer(null)
      } })
  },
  finishTimedCheckin() {
    const { checkinTimer: timer, activeCard, actionBusy, switching, undoing, refreshing } = this.data
    const item = activeCard[0]
    if (!timer || timer.id !== item?.id || actionBusy || switching || undoing || refreshing) return
    const now = Date.now()
    const today = beijingTodayKey(now)
    if (this.data.selectionDate && this.data.selectionDate !== today) {
      return this.load().then(() => wx.showToast({ title: '日期已更新，请再次结束计时', icon: 'none' }))
    }
    const stopped = timer.stoppedAt ? timer : { ...timer, stoppedAt: now, timedDate: today }
    if (timer.repeat && stopped.timedDate !== today) {
      wx.showModal({ title: '这段计时已在前一天结束',
        content: `${stopped.timedDate} 的计时时长为 ${clockText(elapsedSeconds(stopped))}。请先在统计中核对记录，再取消这段计时。`,
        showCancel: false })
      return
    }
    if (item.my_checkin?.skipped) {
      wx.showToast({ title: '请先撤销今天的跳过，再结束计时', icon: 'none' })
      return
    }
    // A running session belongs to the day it ends. The new day can have no first record yet.
    const repeat = !!item.checked_today
    const durationSeconds = elapsedSeconds(stopped)
    if (durationSeconds > MAX_SECONDS) {
      wx.showToast({ title: '单次计时不能超过 24 小时', icon: 'none' })
      return
    }
    if (!durationSeconds) {
      wx.showToast({ title: '计时至少 1 秒', icon: 'none' })
      return
    }
    if (stopped !== timer || !!stopped.repeat !== repeat) this.setCheckinTimer({ ...stopped, repeat })
    this.prepareCheckinReminder({ detail: { id: timer.id } })
    return this.checkIn({ detail: { id: timer.id, durationSeconds, timedDate: stopped.timedDate,
      timedEndedAt: new Date(stopped.stoppedAt).toISOString(), ...(repeat ? { repeat: true } : {}) } })
  },
  onTimedCheckinSaved(id) {
    if (this.data.checkinTimer?.id === id) this.setCheckinTimer(null)
  }
}

module.exports = { checkinTimer, elapsedSeconds, clockText }
