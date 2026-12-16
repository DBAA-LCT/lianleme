// 作者：DBAA-LCT｜话题额度交互逻辑
const api = require('../../api/request')
const { publicAsset } = require('../../utils/public-asset')
const { prefersReducedMotion } = require('../../utils/motion-preference')
const { randomQuotaTheme } = require('./theme')

let previousTheme = null

Page({
  data: { loading: true, error: false, quota: null, progress: 0, theme: 0, reduced: false,
    quotaArt: publicAsset('illustrations/journal-notebook.png') },
  onShow() {
    this.visitTheme = null
    this.setData({ reduced: prefersReducedMotion() })
    return this.load()
  },
  onUnload() { this.unloaded = true },
  async load() {
    this.setData({ loading: true, error: false })
    try {
      const app = getApp()
      await app.ensureLogin()
      const quota = await api.request('/me/topic-quota')
      if (!this.unloaded) {
        if (quota.unlimited && this.visitTheme == null) {
          this.visitTheme = randomQuotaTheme(previousTheme)
          previousTheme = this.visitTheme
        }
        this.showQuota(quota, this.visitTheme ?? 0)
      }
    } catch (_) {
      if (!this.unloaded) this.setData({ loading: false, error: true })
    }
  },
  showQuota(quota, theme) {
    const backgroundColor = quota.unlimited ? '#181917' : '#ededed'
    this.setData({ quota, theme, progress: 100 * quota.qualifying_days / quota.days_required, loading: false })
    wx.setNavigationBarColor({ frontColor: quota.unlimited ? '#ffffff' : '#000000', backgroundColor })
    wx.setBackgroundColor({ backgroundColor })
  }
})
