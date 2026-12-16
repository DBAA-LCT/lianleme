// 作者：DBAA-LCT｜订阅提醒交互逻辑
const projectApi = require('../../api/project-paths')
const api = require('../../api/request')
const { HOME_TAB_PATH } = require('../../utils/tab-gestures')
const config = require('../../config')
const app = getApp()
const { dateKey, timeText, displayReminder, newRequestId } = require('../../utils/reminders')

const { shareToday } = require('../../utils/share-today')

Page({
  onShareAppMessage: shareToday,
  data: {
    loading: true, loadError: '', enabled: false, projects: [], projectIndex: 0,
    date: '', time: '', minDate: '', maxDate: '', reminders: [], saving: false,
    cancellingId: '', error: '', success: '', accepted: false
  },
  onLoad(options) { this.initialProjectId = options.project || '' },
  onShow() { this.load() },
  onUnload() { this.unloaded = true },
  now() { return new Date(Date.now() + (this.clockOffset || 0)) },
  async load() {
    this.setData({ loading: true, loadError: '' })
    if (!this.initialProjectId) {
      this.setData({ loading: false, loadError: '请从首页的待办提醒入口，设置这个待办的提醒' })
      return
    }
    try {
      await app.ensureLogin()
      const [settings, projects, reminders, me] = await Promise.all([
        api.request('/reminders/config'), api.request(projectApi.collection), api.request('/me/reminders?project_id=' + encodeURIComponent(this.initialProjectId)), api.request('/me')
      ])
      if (this.unloaded) return
      this.clockOffset = new Date(settings.server_time).getTime() - Date.now()
      this.templateId = settings.template_id
      this.storageKey = `reminder-intent:${config.API_BASE}:${me.id}`
      const choices = projects.filter(item => item.id === this.initialProjectId)
      if (!choices.length) {
        this.setData({ loading: false, loadError: '这个待办不存在或已不可访问，请返回首页' })
        return
      }
      this.storageKey += ':' + this.initialProjectId
      let pending
      try { pending = wx.getStorageSync(this.storageKey) } catch (_) {}
      // A successful save with a lost HTTP response is recovered by its request ID.
      if (pending && reminders.some(row => row.request_id === pending.request_id)) {
        pending = null
        try { wx.removeStorageSync(this.storageKey) } catch (_) {}
      }
      this.acceptedIntent = pending && choices.some(item => item.id === pending.project_id) ? pending : null
      const selectedId = this.acceptedIntent ? this.acceptedIntent.project_id :
        (this.data.projects[this.data.projectIndex] || {}).id || this.initialProjectId
      const now = this.now()
      const soon = new Date(now.getTime() + (choices[0].checked_today ? 86400000 : 2 * 60000))
      const previous = settings.projects && settings.projects[this.initialProjectId]
      const pendingTime = this.acceptedIntent && new Date(this.acceptedIntent.scheduled_at)
      const time = this.data.time || previous?.time || timeText(soon)
      const soonDate = dateKey(soon)
      const defaultDate = new Date(`${soonDate}T${time}:00+08:00`).getTime() >= now.getTime() + 60000
        ? soonDate : dateKey(new Date(soon.getTime() + 86400000))
      const fixedDate = choices[0].today_only
      this.setData({ projects: choices, projectIndex: Math.max(0, choices.findIndex(item => item.id === selectedId)),
        date: fixedDate || (pendingTime ? dateKey(pendingTime) : this.data.date || defaultDate),
        time: pendingTime ? timeText(pendingTime) : time,
        minDate: fixedDate || dateKey(now), maxDate: fixedDate || dateKey(new Date(now.getTime() + 30 * 86400000)),
        enabled: settings.enabled, reminders: reminders.filter(row => row.project_id === this.initialProjectId).map(displayReminder),
        accepted: !!this.acceptedIntent, loading: false })
    } catch (error) {
      if (!this.unloaded) this.setData({ loading: false, loadError: error.statusCode === 404 ?
        '提醒服务尚未更新，请稍后重试' : '暂时无法加载提醒，请检查网络后重试' })
    }
  },
  goHome() { wx.switchTab({ url: HOME_TAB_PATH }) },
  changeDate(event) { if (!this.data.saving && !this.data.accepted) this.setData({ date: event.detail.value, error: '', success: '' }) },
  changeTime(event) { if (!this.data.saving && !this.data.accepted) this.setData({ time: event.detail.value, error: '', success: '' }) },
  subscribe() {
    if (this.data.loading || this.data.loadError || this.data.saving || !this.data.enabled) return
    if (this.acceptedIntent) return this.persistReminder()
    const project = this.data.projects[this.data.projectIndex]
    if (!project) return
    if (project.today_only && (project.checked_today || project.today_only !== this.data.date)) {
      this.setData({ error: '仅当天待办只能在打卡前预约当天提醒', success: '' })
      return
    }
    const scheduled = new Date(`${this.data.date}T${this.data.time}:00+08:00`)
    if (!Number.isFinite(scheduled.getTime()) || scheduled.getTime() < this.now().getTime() + 60000) {
      this.setData({ error: '请选择至少一分钟后的提醒时间', success: '' })
      return
    }
    if (this.data.reminders.some(row => row.project_id === project.id && row.date === this.data.date && row.active)) {
      this.setData({ error: '这个待办当天已有提醒，可以先取消原提醒', success: '' })
      return
    }
    if (typeof wx.requestSubscribeMessage !== 'function') {
      this.setData({ error: '请更新微信后再设置提醒', success: '' })
      return
    }
    const intent = { project_id: project.id, scheduled_at: scheduled.toISOString(), request_id: newRequestId() }
    this.setData({ saving: true, error: '', success: '' })
    // Must run directly inside the tap handler, before any await/network operation.
    wx.requestSubscribeMessage({
      tmplIds: [this.templateId],
      success: result => {
        if (result[this.templateId] !== 'accept') {
          this.setData({ saving: false, error: '未获得订阅授权，本次提醒没有设置。可重新订阅，或在小程序设置中检查通知权限。' })
          return
        }
        this.acceptedIntent = intent
        try { wx.setStorageSync(this.storageKey, intent) } catch (_) {}
        this.setData({ accepted: true })
        this.persistReminder()
      },
      fail: () => this.setData({ saving: false, error: '订阅未完成，本次提醒没有设置，请重试' })
    })
  },
  async persistReminder() {
    if (!this.acceptedIntent || this.persisting) return
    this.persisting = true
    this.setData({ saving: true, error: '', success: '' })
    try {
      const row = await api.request('/me/reminders', 'POST', this.acceptedIntent)
      this.acceptedIntent = null
      try { wx.removeStorageSync(this.storageKey) } catch (_) {}
      const reminders = [displayReminder(row), ...this.data.reminders.filter(item => item.id !== row.id)]
      this.setData({ accepted: false, reminders, success: '本次提醒已设置，到时已打卡就不再通知' })
    } catch (error) {
      this.setData({ error: error.statusCode === 422 ? '提醒时间已过或超出范围，请放弃本次设置后重新选择' :
        `授权已完成，但提醒还未保存。${error.message || '请检查网络'}；可直接重试保存。` })
    } finally {
      this.persisting = false
      this.setData({ saving: false })
    }
  },
  discardIntent() {
    if (this.data.saving) return
    wx.showModal({ title: '放弃未保存的提醒？', content: '这只会清除本机待保存的设置。如果服务器已收到提醒，它仍会显示在下方列表中，可单独取消。',
      confirmText: '放弃设置', cancelText: '继续保存', success: result => {
        if (!result.confirm) return
        this.acceptedIntent = null
        try { wx.removeStorageSync(this.storageKey) } catch (_) {}
        this.setData({ accepted: false, error: '', success: '' })
        this.load()
      } })
  },
  cancelReminder(event) {
    if (this.data.cancellingId) return
    const id = event.currentTarget.dataset.id
    const row = this.data.reminders.find(item => item.id === id)
    if (!row || !row.cancellable) return
    wx.showModal({ title: '取消这次提醒？', content: `${row.project_title} · ${row.when}\n取消提醒不会影响打卡记录。`,
      confirmText: '取消提醒', cancelText: '保留', success: async result => {
        if (!result.confirm || this.data.cancellingId) return
        this.setData({ cancellingId: id, error: '', success: '' })
        try {
          await api.request(`/me/reminders/${id}`, 'DELETE')
          this.setData({ reminders: this.data.reminders.map(item => item.id === id ? displayReminder({ ...item, status: 'cancelled' }) : item) })
        } catch (error) { this.setData({ error: error.message || '取消失败，请刷新重试' }) }
        finally { this.setData({ cancellingId: '' }) }
      } })
  }
})
