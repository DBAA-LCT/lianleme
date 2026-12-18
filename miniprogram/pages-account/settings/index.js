// 作者：DBAA-LCT｜设置交互逻辑
const { appReducesMotion, setAppReducesMotion } = require('../../utils/motion-preference')
const api = require('../../api/request')
const { statisticsViews, statisticsDefaultView, setStatisticsDefaultView } = require('../../utils/statistics-preference')
const { isNiumaClockLinkEnabled, setNiumaClockLinkEnabled } = require('../../utils/niuma-clock-preference')
const { showsTodayTopic, setShowsTodayTopic } = require('../../utils/topic-preference')
const { opensNoteAfterCheckin, setOpensNoteAfterCheckin } = require('../../utils/checkin-note-preference')
const { socialEnabled } = require('../../utils/social-mode')

const { shareToday } = require('../../utils/share-today')

Page({
  onShareAppMessage: shareToday,
  data: { reduceMotion: false, niumaClockLinkEnabled: true, todayTopicVisible: true, customTopicQuotaLabel: '', autoOpenNote: false,
    canDeleteAccount: false, socialEnabled: socialEnabled(), statisticsViews, statisticsViewIndex: 0 },
  onLoad(query = {}) {
    this.demoMode = query.demo === '1'
    if (this.demoMode) {
      this.setData({ customTopicQuotaLabel: '还剩 2 次' })
      wx.setNavigationBarTitle({ title: '设置 · 演示' })
    }
  },
  onShow() {
    if (this.demoMode) return
    this.setData({ reduceMotion: appReducesMotion(),
      todayTopicVisible: showsTodayTopic(),
      autoOpenNote: opensNoteAfterCheckin(),
      niumaClockLinkEnabled: isNiumaClockLinkEnabled(), statisticsViewIndex: this.getStatisticsViewIndex() })
    return Promise.all([this.loadAccountCapability(), this.loadTopicQuota()])
  },
  onUnload() { this.unloaded = true },
  async loadAccountCapability() {
    const app = getApp()
    let canDeleteAccount = app.globalData?.user?.can_delete_account
    if (typeof canDeleteAccount !== 'boolean') {
      try {
        await app.ensureLogin()
        const profile = await api.request('/me')
        canDeleteAccount = profile.can_delete_account
      } catch (_) { canDeleteAccount = false }
    }
    if (!this.unloaded) this.setData({ canDeleteAccount: canDeleteAccount === true })
  },
  openAccountPrivacy() {
    if (this.data.canDeleteAccount) wx.navigateTo({ url: '/pages-account/account-privacy/account-privacy' })
  },
  async loadTopicQuota() {
    if (!socialEnabled()) return
    this.setData({ customTopicQuotaLabel: '' })
    try {
      await getApp().ensureLogin()
      const quota = await api.request('/me/topic-quota')
      if (!this.unloaded && Number.isInteger(quota?.remaining)) {
        this.setData({ customTopicQuotaLabel: quota.unlimited ? '∞ 次' : `还剩 ${quota.remaining} 次` })
      }
    } catch (_) {}
  },
  openTopicQuota() {
    if (this.demoMode) return wx.showToast({ title: this.data.customTopicQuotaLabel, icon: 'none' })
    wx.navigateTo({ url: '/pages-account/topic-quota/index' })
  },
  getStatisticsViewIndex() {
    const mode = statisticsDefaultView()
    return statisticsViews.findIndex(view => view.mode === mode)
  },
  changeStatisticsView(event) {
    const index = Number(event.detail.value)
    const view = statisticsViews[index]
    if (!view) return
    this.savePreference('statisticsViewIndex', index, () => this.getStatisticsViewIndex(),
      () => setStatisticsDefaultView(view.mode))
  },
  changeReduceMotion(event) {
    this.savePreference('reduceMotion', event.detail.value, appReducesMotion, setAppReducesMotion)
  },
  changeTodayTopic(event) {
    this.savePreference('todayTopicVisible', event.detail.value, showsTodayTopic, setShowsTodayTopic)
  },
  changeAutoOpenNote(event) {
    this.savePreference('autoOpenNote', event.detail.value, opensNoteAfterCheckin, setOpensNoteAfterCheckin)
  },
  openTabLayout() {
    if (this.demoMode) return wx.showToast({ title: '本页用于练习显示设置', icon: 'none' })
    wx.navigateTo({ url: '/pages-account/tab-layout/index' })
  },
  changeNiumaClockLink(event) {
    this.savePreference('niumaClockLinkEnabled', event.detail.value, isNiumaClockLinkEnabled, setNiumaClockLinkEnabled)
  },
  savePreference(field, value, read, write) {
    if (this.demoMode) return this.setData({ [field]: value })
    try {
      write(value)
      this.setData({ [field]: value })
    } catch (_) {
      this.setData({ [field]: read() })
      wx.showToast({ title: '设置未保存，请重试', icon: 'none' })
    }
  }
})
