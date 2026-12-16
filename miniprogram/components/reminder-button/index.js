// 作者：DBAA-LCT｜提醒按钮交互逻辑
const projectApi = require('../../api/project-paths')
const api = require('../../api/request')
const config = require('../../config')
const { timeText, newRequestId } = require('../../utils/reminders')
const { readCheckinGuide, saveCheckinGuide } = require('../../utils/checkin-guide')

Component({
  options: { virtualHost: true },
  properties: { projectId: String, title: String, disabled: Boolean, favorite: Boolean, ready: Boolean, checked: Boolean,
    checkinId: String, reminderAt: String, reminderId: String, templateId: String, userId: String, guide: Boolean, demo: Boolean,
    editTime: Boolean, reminderTime: String, timeExpanded: Boolean, manage: Boolean, guideTarget: String },
  data: { saving: false, confirming: false, error: '', accepted: false, ringing: false, bellMotion: '' },
  lifetimes: {
    attached() {
      this.iconInitialized = !!this.data.ready
      this.bellBooked = !!(this.data.checked && this.data.reminderId)
    },
    detached() { this.stopBellAnimation() }
  },
  pageLifetimes: { hide() { this.stopBellAnimation(); this.setData({ ringing: false, bellMotion: '' }) } },
  observers: {
    'userId,projectId,checkinId,ready,checked'() { this.restoreDraft() },
    'checked,ready,reminderId'(checked, ready, reminderId) { this.renderBellState(checked, ready, reminderId) },
    error(message) { if (message) wx.showToast({ title: String(message), icon: 'none' }) }
  },
  methods: {
    stopBellAnimation() { if (this.bellTimer) clearTimeout(this.bellTimer); this.bellTimer = null },
    renderBellState(checked, ready, reminderId) {
      const booked = !!(checked && reminderId)
      const animate = ready && this.iconInitialized && booked !== this.bellBooked
      this.iconInitialized = !!ready
      this.bellBooked = booked
      if (!animate) return
      this.stopBellAnimation()
      this.setData({ ringing: true, bellMotion: booked ? 'on' : 'off' })
      this.bellTimer = setTimeout(() => { this.bellTimer = null; this.setData({ ringing: false, bellMotion: '' }) }, 500)
    },
    noop() {},
    openTime() {
      if (!this.data.disabled && !this.data.saving && (!this.data.guideTarget || this.data.guideTarget === 'time')) this.triggerEvent('edittime')
    },
    key() { return `reminder-checkbox:${config.API_BASE}:${this.data.userId}:${this.data.projectId}` },
    restoreDraft() {
      if (this.data.guide || !this.data.userId || !this.data.projectId) return
      let draft
      try { draft = wx.getStorageSync(this.key()) } catch (_) {}
      if (draft && (typeof draft !== 'object' || draft.checkin_id !== this.data.checkinId)) draft = null
      if (this.data.checked && this.data.reminderId) {
        try { wx.removeStorageSync(this.key()) } catch (_) {}
        draft = null
      }
      this.acceptedIntent = draft && draft.opt_in === true && draft.request_id ? draft : null
      this.setData({ accepted: !!this.acceptedIntent,
        ...(this.data.checked || (!this.acceptedIntent && !this.data.saving) ? { error: '' } : {}) })
    },
    toggle() {
      if (this.data.guideTarget && this.data.guideTarget !== 'toggle') return
      if (this.data.disabled || this.data.saving || this.data.confirming || !this.data.projectId || !this.data.favorite) return
      if (this.data.demo) {
        this.triggerEvent('updated', { id: this.data.projectId, enabled: !this.data.checked })
        return
      }
      if (this.data.guide) {
        try {
          const progress = readCheckinGuide(this.data.userId)
          if (!progress) return
          const enabled = !this.data.checked
          saveCheckinGuide(this.data.userId, { ...progress, reminder: enabled })
          this.triggerEvent('updated', { id: this.data.projectId, enabled })
        } catch (error) { api.errorToast(error) }
        return
      }
      if (!this.data.ready || !this.data.userId || !this.data.templateId) {
        this.setData({ error: '提醒设置正在加载，请稍后再试' })
        this.triggerEvent('updated', { id: this.data.projectId }); return
      }
      if (this.data.checked) return this.data.checkinId ? this.confirmCancel() : this.saveChoice(false)
      if (!this.data.checkinId) return this.saveChoice(true)
      if (this.acceptedIntent) return this.persist()
      if (typeof wx.requestSubscribeMessage !== 'function') {
        this.setData({ error: '请更新微信后再设置提醒' }); return
      }
      const intent = { checkin_id: this.data.checkinId, opt_in: true, request_id: newRequestId() }
      this.setData({ saving: true, error: '' })
      wx.requestSubscribeMessage({ tmplIds: [this.data.templateId],
        success: result => {
          if (result[this.data.templateId] !== 'accept') {
            this.setData({ saving: false, error: '未获订阅授权，明天的提醒没有开启' }); return
          }
          this.acceptedIntent = intent
          try { wx.setStorageSync(this.key(), intent) } catch (_) {}
          this.setData({ accepted: true })
          this.persist()
        },
        fail: () => this.setData({ saving: false, error: '订阅未完成，明天的提醒没有开启' }) })
    },
    async persist() {
      if (!this.acceptedIntent || this.persisting) return
      this.persisting = true
      this.setData({ saving: true, error: '' })
      try {
        const row = await api.request('/me/reminders/after-checkin', 'POST', this.acceptedIntent)
        this.acceptedIntent = null
        try { wx.removeStorageSync(this.key()) } catch (_) {}
        this.setData({ accepted: false, checked: ['pending', 'sending'].includes(row.status), reminderId: row.id,
          reminderAt: row.scheduled_at ? timeText(row.scheduled_at) : '' })
        this.triggerEvent('updated', { id: this.data.projectId, enabled: this.data.checked, reminder: row })
      } catch (error) {
        this.setData({ error: error.message || '提醒还未保存，点击复选框重试' })
        if (error.statusCode === 409) this.triggerEvent('updated', { id: this.data.projectId })
      } finally { this.persisting = false; this.setData({ saving: false }) }
    },
    confirmCancel() {
      this.setData({ confirming: true })
      wx.showModal({ title: '取消订阅打卡提醒？', content: `取消后，「${this.data.title}」的打卡提醒会关闭。`,
        confirmText: '取消提醒', cancelText: '保留提醒', confirmColor: '#A33838',
        success: result => { this.setData({ confirming: false }); if (result.confirm) return this.saveChoice(false) },
        fail: () => this.setData({ confirming: false }) })
    },
    async saveChoice(enabled) {
      this.setData({ saving: true, error: '' })
      try {
        await api.request(projectApi.projectPath(this.data.projectId, '/reminder-choice'), 'PUT', { enabled })
        if (!enabled) {
          this.acceptedIntent = null
          try { wx.removeStorageSync(this.key()) } catch (_) {}
        }
        this.setData({ checked: enabled, ...(!enabled ? { reminderId: '', reminderAt: '', accepted: false } : {}) })
        this.triggerEvent('updated', { id: this.data.projectId, enabled })
      } catch (error) {
        this.setData({ error: error.message || (enabled ? '提醒选择未保存，请重试' : '取消失败，请重试') })
        this.triggerEvent('updated', { id: this.data.projectId })
      } finally { this.setData({ saving: false }) }
    }
  }
})
