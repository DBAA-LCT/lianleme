// 作者：DBAA-LCT｜计划提醒逻辑
const api = require('../api/request')
const config = require('../config')
const { newRequestId } = require('../utils/reminders')
const { validCalendarDate } = require('../utils/planner-calendar')

// 日程页和 Circal 表盘页共用：订阅某一天的日程截止提醒。页面需提供 data.today / readyForProjects /
// subscribingPlan，并在卸载时把 this.unloaded 置为 true。
async function subscribePlanDeadlineReminders(event) {
  const { date } = event.currentTarget.dataset
  if (
    this.data.subscribingPlan ||
    !this.data.readyForProjects ||
    !validCalendarDate(date) ||
    date < this.data.today
  )
    return
  this.setData({ subscribingPlan: true })
  const path = '/me/plan/deadline-reminders'
  const toast = title => wx.showToast({ title, icon: 'none' })
  try {
    const quote = await api.request(path + '?date=' + date)
    if (this.unloaded) return
    if (!quote.enabled) return toast('日程消息订阅暂不可用')
    const key = `plan-reminder-grant:${config.API_BASE}:${quote.user_id}:${quote.template_id}`
    let requestId = this.planReminderGrant?.key === key ? this.planReminderGrant.id : ''
    try {
      requestId ||= wx.getStorageSync(key)
    } catch (_) {}
    if (!requestId && !quote.pending && !quote.booked) return toast('暂无可订阅的日程提醒')
    if (!requestId && quote.pending && !quote.capacity) return toast('已有 20 条待发提醒')
    const needed = Math.min(quote.pending, quote.capacity)
    if (!requestId && quote.quota < needed) {
      const accepted = await new Promise(resolve =>
        wx.showModal({
          title: '订阅日程提醒',
          content: `截止前 15 分钟发送，同一时间合并。还缺 ${needed - quote.quota} 次微信授权，本次可授权 1 条。`,
          confirmText: '继续订阅',
          success: ({ confirm }) => {
            if (!confirm || this.unloaded) return resolve(null)
            wx.requestSubscribeMessage({
              tmplIds: [quote.template_id],
              success: result => resolve(result[quote.template_id] === 'accept'),
              fail: () => resolve(false)
            })
          },
          fail: () => resolve(null)
        })
      )
      if (accepted === null) return
      if (accepted) {
        requestId = newRequestId()
        this.planReminderGrant = { key, id: requestId }
        try {
          wx.setStorageSync(key, requestId)
        } catch (_) {}
      } else if (!quote.quota) return toast('未获得微信订阅授权')
    }
    if (this.unloaded || getApp().globalData.user?.id !== quote.user_id) return
    const result = await api.request(path, 'POST', {
      date,
      ...(requestId ? { grant: { request_id: requestId } } : {})
    })
    if (requestId) {
      this.planReminderGrant = null
      try {
        wx.removeStorageSync(key)
      } catch (_) {}
    }
    if (this.unloaded) return
    if (result.pending) toast(`已排 ${result.booked} 条，还有 ${result.pending} 条待订阅`)
    else toast(result.booked ? `已排好 ${result.booked} 条日程提醒` : '暂无可订阅的日程提醒')
  } catch (error) {
    if (!this.unloaded) api.errorToast(error)
  } finally {
    if (!this.unloaded) this.setData({ subscribingPlan: false })
  }
}

module.exports = { subscribePlanDeadlineReminders }
