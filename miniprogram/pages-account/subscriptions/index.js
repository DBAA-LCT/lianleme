// 作者：DBAA-LCT｜订阅管理交互逻辑
const api = require('../../api/request')
const { dateKey, displayReminder, timeText } = require('../../utils/reminders')

function groupReminderDays(reminders) {
  const now = Date.now()
  const today = dateKey(now)
  const tomorrow = dateKey(now + 86400000)
  const days = new Map()
  for (const row of [...reminders].sort((a, b) => Date.parse(a.scheduled_at) - Date.parse(b.scheduled_at))) {
    const reminder = displayReminder(row)
    const { date } = reminder
    if (!days.has(date)) {
      const [year, month, day] = date.split('-').map(Number)
      const dateLabel = (year === Number(today.slice(0, 4)) ? '' : `${year}年`) + `${month}月${day}日`
      const weekday = '日一二三四五六'[new Date(date + 'T00:00:00Z').getUTCDay()]
      days.set(date, { date, dateLabel, dayLabel: date === today ? '今天' : date === tomorrow ? '明天' : '周' + weekday, slots: [] })
    }
    const time = timeText(row.scheduled_at)
    const slots = days.get(date).slots
    const last = slots[slots.length - 1]
    if (last?.time === time) last.reminders.push(reminder)
    else slots.push({ time, reminders: [reminder] })
  }
  return [...days.values()]
}

Page({
  data: { loading: true, loadError: false, reminderDays: [], cancellingId: '', permission: '' },

  onShow() {
    this.loadPermission()
    return this.load()
  },
  onUnload() { this.unloaded = true },
  onPullDownRefresh() { return this.onShow().finally(() => wx.stopPullDownRefresh()) },

  loadPermission() {
    wx.getSetting?.({
      withSubscriptions: true,
      success: ({ subscriptionsSetting }) => {
        if (this.unloaded) return
        const enabled = subscriptionsSetting?.mainSwitch
        this.setData({ permission: enabled === true ? '已开启' : enabled === false ? '已关闭' : '' })
      }
    })
  },

  openWechatSettings() {
    wx.openSetting({
      withSubscriptions: true,
      success: () => this.loadPermission(),
      fail: () => wx.showToast({ title: '请从小程序右上角菜单打开设置', icon: 'none' })
    })
  },

  async load() {
    const version = this.loadVersion = (this.loadVersion || 0) + 1
    this.setData({ loading: true, loadError: false })
    try {
      await getApp().ensureLogin()
      const reminders = await api.request('/me/subscription-reminders')
      if (!this.unloaded && version === this.loadVersion) {
        this.setData({ reminderDays: groupReminderDays(reminders), loading: false })
      }
    } catch (_) {
      if (!this.unloaded && version === this.loadVersion) this.setData({ loadError: true, loading: false })
    }
  },

  async cancelReminder({ detail, currentTarget: { dataset: { date, time, id, kind } } }) {
    if (detail.value !== false || this.data.cancellingId) return
    const day = this.data.reminderDays.find(group => group.date === date)
    const slot = day?.slots.find(group => group.time === time)
    const reminder = slot?.reminders.find(row => row.id === id && row.kind === kind)
    if (!reminder?.cancellable) return
    this.setData({ cancellingId: id })
    try {
      const confirmed = await new Promise((resolve, reject) => wx.showModal({
        title: '关闭这条提醒？',
        content: '关闭后，这条消息将不会发送。',
        confirmText: '关闭提醒',
        cancelText: '保留',
        success: result => resolve(result.confirm),
        fail: reject
      }))
      if (!confirmed || this.unloaded) return
      const key = encodeURIComponent(id)
      const path = kind === 'deadline' ? '/me/plan/deadline-reminders/' + key :
        '/me/reminders/' + key + '?keep_choice=true'
      await api.request(path, 'DELETE')
      if (this.unloaded) return
      wx.showToast({ title: '已关闭提醒', icon: 'success' })
      await this.load()
    } catch (error) {
      if (!this.unloaded) {
        api.errorToast(error)
        if ([404, 409].includes(error.statusCode)) await this.load()
      }
    } finally {
      if (!this.unloaded) this.setData({ cancellingId: '' })
    }
  }
})
