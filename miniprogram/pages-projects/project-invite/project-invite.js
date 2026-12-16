// 作者：DBAA-LCT｜待办邀请交互逻辑
const projectApi = require('../../api/project-paths')
const api = require('../../api/request')
const { HOME_TAB_PATH } = require('../../utils/tab-gestures')
const { shareToday } = require('../../utils/share-today')

Page({
  data: { joined: null, error: '', retryable: false, busy: false },
  onLoad(query = {}) {
    this.alive = true
    if (/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(query.id || '')) {
      return wx.redirectTo({ url: '/pages-projects/plan-schedule/index?id=' + encodeURIComponent(query.id) })
    }
    if (query.uid !== undefined || query.token !== undefined) {
      const credential = query.uid ?? query.token
      if (query.uid !== undefined ? /^[a-f0-9]{12}$/i.test(credential) : /^[a-f0-9]{32}$/.test(credential)) {
        this.linkToken = credential
        this.shareMode = query.mode
        return this.join(this.linkToken)
      }
      this.setData({ error: '链接不完整，请向待办成员索取最新的邀请。' })
      return
    }
    this.goHome()
  },
  onUnload() { this.alive = false },
  goHome() {
    if (this.data.joined) getApp().globalData.joinedProjectId = this.data.joined.project_id
    wx.switchTab({ url: HOME_TAB_PATH })
  },
  setRepeat() {
    const id = this.data.joined?.project_id
    if (id) wx.navigateTo({ url: '/pages-projects/plan-schedule/index?id=' + encodeURIComponent(id) + '&edit=schedule' })
  },
  openCodeForm() { return require('../../utils/invite-code').openInviteCode() },
  retryLink() { return this.join(this.linkToken) },
  async join(credential) {
    if (!credential || this.data.busy || this.data.joined) return
    this.setData({ busy: true, error: '' })
    try {
      const joined = await api.request(projectApi.joinInvite, 'POST', { credential, ...(this.shareMode ? { share_mode: this.shareMode } : {}) })
      if (!this.alive) return
      this.setData({ joined })
      wx.showToast({ title: '已加入主页', icon: 'success' })
      if (!joined.new_member) this.goHome()
    } catch (error) {
      if (this.alive) this.setData({ error: error.message || '暂时无法加入，请重试。', retryable: error.statusCode !== 404 })
    } finally {
      if (this.alive) this.setData({ busy: false })
    }
  },
  onShareAppMessage: shareToday
})
