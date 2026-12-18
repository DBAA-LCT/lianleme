// 作者：DBAA-LCT｜创建待办交互逻辑
const projectApi = require('../../api/project-paths')
const api = require('../../api/request')
const { includePlanToday } = require('../../api/schedule')
const { HOME_TAB_PATH } = require('../../utils/tab-gestures')
const { socialEnabled, defaultProjectVisibility } = require('../../utils/social-mode')
const { PlanTimeMode, planTimeOptions, planTimePayload } = require('../../models/plan-item')

const { UNSET_ICON, iconGroups, icons, suggestedEmoji } = require('../../utils/project-icons')

const EMPTY_PREVIEW_TITLE = '___了么'

function normalizeTitle(value) {
  const title = value.trim()
  return title.endsWith('了么') ? title.slice(0, -2).trim() : title
}

const { shareToday } = require('../../utils/share-today')

Page({
  onShareAppMessage: shareToday,
  data: {
    title: '', previewTitle: EMPTY_PREVIEW_TITLE, emoji: UNSET_ICON, color: '#FFFFFF',
    suggestedEmoji, iconGroups, emojiOpen: false,
    submitting: false, checkingProjects: false, projectLoadError: false, existingProject: null, nameError: '', nameFocused: false, submitError: '',
    fromToday: false, socialEnabled: socialEnabled(), timeIndex: 0, timeMode: PlanTimeMode.ALL_DAY, timeLabels: planTimeOptions.map(option => option.label),
    start: '09:00', end: '10:00', deadline: '18:00'
  },
  onLoad({ from, demo } = {}) {
    this.demoMode = demo === '1'
    if (this.demoMode) {
      wx.setNavigationBarTitle({ title: '新建待办 · 演示' })
      return
    }
    if (from === 'today') this.setData({ fromToday: true })
    return this.loadProjects()
  },
  onUnload() { this.unloaded = true },
  pickTimeMode({ detail: { value } }) {
    const timeIndex = Number(value)
    if (planTimeOptions[timeIndex]) this.setData({ timeIndex, timeMode: planTimeOptions[timeIndex].id, submitError: '' })
  },
  pickTime({ currentTarget: { dataset: { field } }, detail: { value } }) {
    this.setData({ [field]: value, submitError: '' })
  },
  updateMatch() {
    const title = normalizeTitle(this.data.title)
    // 个人模式只复用自己同名的私密待办；恢复社交后仍只复用可邀请待办。
    const existingProject = (this.knownProjects || []).find(item =>
      (socialEnabled() ? item.visibility === 'friends' && item.can_invite : item.visibility === 'private')
      && normalizeTitle(item.title) === title) || null
    this.setData({ existingProject, previewTitle: title ? title + '了么' : EMPTY_PREVIEW_TITLE })
    return existingProject
  },
  async loadProjects() {
    if (this.demoMode) return true
    if (this.projectsPromise) return this.projectsPromise
    this.setData({ checkingProjects: true, projectLoadError: false })
    this.projectsPromise = api.request(projectApi.collection + '?include_hidden=true').then(items => {
      if (this.unloaded) return false
      this.knownProjects = items
      this.updateMatch()
      return true
    }).catch(() => { if (!this.unloaded) this.setData({ projectLoadError: true }); return false })
      .finally(() => { if (!this.unloaded) this.setData({ checkingProjects: false }); this.projectsPromise = null })
    return this.projectsPromise
  },
  setTitle(event) {
    if (this.data.submitting) return
    this.setData({ title: event.detail.value, nameError: '', submitError: '' })
    this.updateMatch()
  },
  ignoreSheetTouch() {},
  toggleEmojiPicker() {
    if (!this.data.submitting) this.setData({ emojiOpen: !this.data.emojiOpen })
  },
  pickEmoji(event) {
    if (this.data.submitting) return
    const { value } = event.currentTarget.dataset
    if (icons.has(value)) this.setData({ emoji: value, emojiOpen: false })
  },
  blurName() { this.setData({ nameFocused: false }) },
  async useExisting(existing, restore = false) {
    if (restore && existing.hidden) await api.request(projectApi.projectPath(existing.id, '/hidden'), 'PUT', { hidden: false })
    await includePlanToday(existing.id)
    this.openToday(existing.id, restore ? '待办已恢复并加入今天' : '已加入今天，可直接打卡')
  },
  openToday(id, message) {
    if (this.unloaded) return
    getApp().globalData.planCheckinProjectId = id
    wx.showToast({ title: message, icon: 'none' })
    wx.switchTab({ url: HOME_TAB_PATH, fail: () => {
      if (!this.unloaded) this.setData({ submitting: false, submitError: '待办已加入今天，打开失败，请重试。' })
    } })
  },
  async restoreExisting() {
    if (this.demoMode) return
    const chosen = this.data.existingProject
    if (!chosen?.hidden || this.data.submitting) return
    this.setData({ submitting: true, submitError: '' })
    try {
      if (!await this.loadProjects()) throw new Error('暂时无法检查待办，请重试')
      if (this.unloaded) return
      const existing = this.updateMatch()
      if (!existing || existing.id !== chosen.id) throw new Error('待办已变化，请重新选择')
      await this.useExisting(existing, true)
    } catch (error) {
      if (!this.unloaded) this.setData({ submitting: false, submitError: error.message || '暂时无法恢复，请重试。' })
    }
  },
  async submit() {
    if (this.data.submitting) return
    const title = normalizeTitle(this.data.title)
    if (!title) {
      this.setData({ nameError: '请输入待办名称', nameFocused: true, submitError: '' })
      return
    }
    const { emoji, color, timeMode, start, end, deadline } = this.data
    if (this.demoMode) {
      const time = planTimePayload(timeMode, start, end, deadline)
      if (!time) return this.setData({ submitError: '结束时间需晚于开始时间' })
      this.setData({ submitting: true, submitError: '' })
      this.getOpenerEventChannel().emit('demoProjectCreated', {
        title: title + '了么', emoji, color, visibility: 'private',
        schedule: { mode: 'daily', ...time }
      })
      return wx.navigateBack({ fail: () => this.setData({ submitting: false }) })
    }
    this.setData({ submitting: true, submitError: '' })
    try {
      if (!await this.loadProjects()) throw new Error('暂时无法检查名称，请重试')
      if (this.unloaded) return
      const existing = this.updateMatch()
      if (existing) {
        if (existing.hidden) {
          this.setData({ submitting: false, submitError: '' })
          return
        }
        await this.useExisting(existing)
        return
      }
      const time = planTimePayload(timeMode, start, end, deadline)
      if (!time) {
        this.setData({ submitting: false, submitError: '结束时间需晚于开始时间' })
        return
      }
      const created = await api.request(projectApi.collection, 'POST', { title, emoji, color, visibility: defaultProjectVisibility('friends'),
        ...(timeMode !== PlanTimeMode.ALL_DAY ? { plan_time: time } : {}) })
      if (this.unloaded) return
      if (this.data.fromToday) {
        this.openToday(created.id, '待办已创建，可以打卡了')
        return
      }
      wx.redirectTo({
        url: '/pages-projects/plan-schedule/index?id=' + encodeURIComponent(created.id),
        fail: () => wx.navigateBack()
      })
    } catch (error) {
      if (this.unloaded) return
      if (error.statusCode === 409 && await this.loadProjects() && this.updateMatch()) {
        this.setData({ submitting: false })
      } else {
        this.setData({ submitting: false, submitError: error.message || '暂时无法提交，请重试。' })
      }
    }
  }
})
