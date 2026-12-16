// 作者：DBAA-LCT｜今日提醒的时间设置与订阅
const { beijingTodayKey } = require('../../utils/habit-calendar')
const projectApi = require('../../api/project-paths')
const api = require('../../api/request')
const config = require('../../config')
const { newRequestId } = require('../../utils/reminders')

module.exports = {
  onReminderUpdated(event) {
    if (
      event &&
      event.detail &&
      typeof event.detail.enabled === 'boolean' &&
      this.reminderRenewals
    ) {
      this.reminderRenewals.updateChoice(
        event.detail.id,
        event.detail.enabled,
        event.detail.reminder
      )
      this.showProjects(this.data.projects)
    }
    return this.prepareReminderRenewals()
  },
  async prepareReminderRenewals({ refreshOnly = false } = {}) {
    if (typeof wx === 'undefined' || typeof wx.requestSubscribeMessage !== 'function') return
    const version = (this.reminderSettingsVersion = (this.reminderSettingsVersion || 0) + 1)
    try {
      await getApp().ensureLogin()
      const settings = await api.request('/reminders/config')
      if (version !== this.reminderSettingsVersion || this.visible === false) return
      this.reminderRenewals.configure(settings)
      this.showProjects(this.data.projects)
      if (refreshOnly) return
      await this.reminderRenewals.retry()
      if (this.visible !== false) this.showProjects(this.data.projects)
    } catch (_) {
      // 提醒配置失败时仍允许页面加载和打卡。
      if (!refreshOnly && version === this.reminderSettingsVersion)
        this.reminderRenewals.configure(null)
    }
  },
  prepareCheckinReminder(event) {
    if (this.data.selectionDate && this.data.selectionDate !== beijingTodayKey()) return
    if (this.data.actionBusy || this.data.cancelOpen || this.data.undoing || !this.reminderRenewals)
      return
    const id = event.detail && event.detail.id
    const project = this.data.projects.find(item => item.id === id)
    if (
      !project ||
      project.isGuide ||
      project.today_only ||
      !project.favorite ||
      project.checked_today
    )
      return
    this.reminderTickets = this.reminderTickets || {}
    this.reminderTickets[id] = this.reminderRenewals.begin(id)
  },
  scheduleReminderRefresh() {
    clearTimeout(this.reminderRefreshTimer)
    const card = this.data.activeCard[0]
    if (!this.visible || !card?.reminderRefreshAt || this.data.reminderEditor?.id !== card.id)
      return
    const delay = card.reminderRefreshAt - Date.now()
    if (delay > 86400000) return
    this.reminderRefreshTimer = setTimeout(
      () => {
        if (!this.visible || this.data.reminderEditor?.id !== card.id) return
        this.showProjects(this.data.projects)
        this.prepareReminderRenewals({ refreshOnly: true })
      },
      Math.max(0, delay)
    )
    this.reminderRefreshTimer?.unref?.()
  },
  toggleReminderTime(event) {
    const [card] = this.data.activeCard
    const editor = this.data.reminderEditor
    if (
      !card?.favorite ||
      card.today_only ||
      card.isGuide ||
      card.id !== event.detail.id ||
      editor?.saving ||
      this.data.reminderAdding
    )
      return
    if (editor?.id === card.id) return this.closeReminderTime()
    this.setData({
      reminderEditor: {
        id: card.id,
        manage: !!card.checked_today,
        time: card.reminderTime || '20:00',
        saving: false,
        ...(this.pendingReminderAddition(card) ? { retryAdd: true } : {})
      }
    })
    this.scheduleReminderRefresh()
  },
  closeReminderTime() {
    const editor = this.data.reminderEditor
    if (editor && !editor.saving && !this.data.reminderAdding) {
      clearTimeout(this.reminderRefreshTimer)
      this.setData({ reminderEditor: null })
    }
  },
  toggleManagedReminder() {
    const editor = this.data.reminderEditor
    if (
      !editor?.manage ||
      editor.saving ||
      this.data.reminderAdding ||
      editor.id !== this.data.activeId
    )
      return
    return this.selectComponent('#current-project-card')?.toggleManagedReminder(editor.id)
  },
  changeReminderTime(event) {
    const editor = this.data.reminderEditor
    if (editor && !editor.saving && !this.data.reminderAdding)
      this.setData({ 'reminderEditor.time': event.detail.value })
  },
  reminderAdditionKey(card) {
    return `reminder-add:${config.API_BASE}:${card.reminderUser}:${card.id}`
  },
  pendingReminderAddition(card) {
    const key = this.reminderAdditionKey(card)
    let intent = this.reminderAddition?.key === key ? this.reminderAddition.intent : null
    try {
      intent ||= wx.getStorageSync(key)
    } catch (_) {}
    return intent?.project_id === card.id && typeof intent.request_id === 'string' ? intent : null
  },
  async addReminder() {
    const [card] = this.data.activeCard
    const editor = this.data.reminderEditor
    if (
      !editor ||
      editor.id !== card?.id ||
      editor.saving ||
      !card.reminderReady ||
      !card.favorite ||
      card.isGuide ||
      card.today_only ||
      this.data.reminderAdding ||
      this.data.actionBusy ||
      this.data.refreshing ||
      this.data.undoing
    )
      return
    const { id, reminderTemplate, reminderUser } = card
    if (!reminderTemplate || !reminderUser) return
    const app = getApp()
    const sessionVersion = app.sessionVersion
    const key = this.reminderAdditionKey(card)
    let intent = this.pendingReminderAddition(card)
    this.setData({ reminderAdding: true })
    try {
      if (!intent) {
        const accepted = await new Promise((resolve, reject) =>
          wx.requestSubscribeMessage({
            tmplIds: [reminderTemplate],
            success: result => resolve(result[reminderTemplate] === 'accept'),
            fail: reject
          })
        )
        if (app.sessionVersion !== sessionVersion) return
        if (!accepted) {
          wx.showToast({ title: '未获得微信订阅授权', icon: 'none' })
          return
        }
        intent = { project_id: id, time: editor.time, request_id: newRequestId() }
        this.reminderAddition = { key, intent }
        try {
          wx.setStorageSync(key, intent)
        } catch (_) {}
      }
      const user = app.globalData.user || (await app.getProfile())
      if (app.sessionVersion !== sessionVersion) return
      if (user?.id !== reminderUser) throw new Error('登录账号已变更，请重新打开提醒设置')
      const result = await api.request('/me/reminders/extend', 'POST', intent)
      this.reminderAddition = null
      try {
        wx.removeStorageSync(key)
      } catch (_) {}
      if (app.sessionVersion !== sessionVersion) return
      if (this.data.reminderEditor?.id === id) this.setData({ 'reminderEditor.retryAdd': false })
      const [reminder] = result.reminders
      if (this.reminderRenewals.cardState(id).reminderUser === reminderUser && this.visible) {
        if (['pending', 'sending'].includes(reminder.status)) {
          this.reminderRenewals.updateTime(id, reminderUser, intent.time, reminder)
          this.onReminderUpdated({ detail: { id, enabled: true } })
          wx.showToast({ title: '已增加 1 次提醒', icon: 'none' })
        } else {
          this.prepareReminderRenewals()
          wx.showToast({ title: '这次排期已结束', icon: 'none' })
        }
      }
    } catch (error) {
      if (app.sessionVersion !== sessionVersion) return
      if (this.data.reminderEditor?.id === id) this.setData({ 'reminderEditor.retryAdd': !!intent })
      api.errorToast(intent ? error : new Error('订阅未完成，请重试'))
    } finally {
      this.setData({ reminderAdding: false })
    }
  },
  async saveReminderTime() {
    const editor = this.data.reminderEditor
    if (!editor || editor.saving || this.data.reminderAdding || editor.id !== this.data.activeId)
      return
    const { id, time } = editor
    const userId = this.data.activeCard[0]?.reminderUser
    if (!editor.manage) {
      const draftUser = getApp().globalData?.user?.id || userId
      if (!draftUser) return api.errorToast(new Error('登录后可以设置提醒时间'))
      this.reminderRenewals.stageTime(id, draftUser, time)
      this.closeReminderTime()
      this.showProjects(this.data.projects)
      return
    }
    const save = (this.reminderTimeSave = { id })
    this.setData({ 'reminderEditor.saving': true })
    try {
      const result = await api.request(projectApi.projectPath(id, '/reminder-time'), 'PUT', {
        time
      })
      if (!this.visible) return
      if (this.reminderTimeSave !== save) return this.prepareReminderRenewals()
      const knownUser = this.reminderRenewals.cardState(id).reminderUser
      if (userId && userId === knownUser) {
        this.reminderSettingsVersion = (this.reminderSettingsVersion || 0) + 1
        this.reminderRenewals.updateTime(id, userId, result.time, result.reminder)
        this.showProjects(this.data.projects)
      } else {
        this.prepareReminderRenewals()
      }
      if (this.data.reminderEditor?.id === id && this.data.reminderEditor.saving)
        this.setData({ reminderEditor: null })
    } catch (error) {
      if (
        this.reminderTimeSave === save &&
        this.data.reminderEditor?.id === id &&
        this.data.reminderEditor.saving
      ) {
        this.setData({ 'reminderEditor.saving': false })
        api.errorToast(error)
      }
    }
  }
}
