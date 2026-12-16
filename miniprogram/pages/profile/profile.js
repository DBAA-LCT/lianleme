// 作者：DBAA-LCT｜个人中心交互逻辑
const { tabIndexFor, syncPageTab } = require('../../utils/tab-gestures')
const api = require('../../api/request')
const { defaultAvatarFor } = require('../../utils/avatar')
const { withSeasonalTheme } = require('../../utils/seasonal-theme')
const app = getApp()
const tabIndex = tabIndexFor('/pages/profile/profile')
const { shareToday } = require('../../utils/share-today')

Page(withSeasonalTheme({
  onShareAppMessage: shareToday,
  onReady() { syncPageTab(this, tabIndex) },
  data: { nickname: '', defaultAvatar: '', avatarPath: '', profileReady: false, profileLoading: true, profileError: false },
  onShow() {
    if (app.accountClosed) {
      app.showClosedAccount()
      return
    }
    const tabBar = this.getTabBar && this.getTabBar()
    if (tabBar) tabBar.syncSelected(tabIndex)
    const version = this.profileLoadVersion = (this.profileLoadVersion || 0) + 1
    this.setData({ profileLoading: true, profileError: false }, () => this.afterPaint(() => {
      if (version === this.profileLoadVersion) {
        this.loadProfile(version)
      }
    }))
  },
  onHide() {
    this.profileLoadVersion = (this.profileLoadVersion || 0) + 1
  },
  onUnload() { this.onHide() },
  afterPaint(callback) {
    if (typeof wx !== 'undefined' && typeof wx.nextTick === 'function') wx.nextTick(callback)
    else setTimeout(callback, 0)
  },
  async loadProfile(version) {
    try {
      await app.ensureLogin()
      const me = await api.request('/me')
      let avatarPath = me.avatar_url || ''
      if (avatarPath.startsWith('/images/files/')) {
        try { avatarPath = await api.downloadImage(avatarPath) } catch (error) { avatarPath = '' }
      }
      if (version !== this.profileLoadVersion) return
      if (app.globalData) app.globalData.user = me
      this.setData({ nickname: me.nickname, defaultAvatar: defaultAvatarFor(me), avatarPath, profileReady: true, profileLoading: false,
        profileError: false }, () => {
        if (version !== this.profileLoadVersion || !app.globalData?.openProfileEditor) return
        delete app.globalData.openProfileEditor
        this.editProfile()
      })
    } catch (error) {
      if (version !== this.profileLoadVersion || app.accountClosed) return
      this.setData({ profileLoading: false, profileError: true })
      api.errorToast(error)
    }
  },
  reloadProfile() {
    const version = this.profileLoadVersion = (this.profileLoadVersion || 0) + 1
    this.setData({ profileLoading: true, profileError: false })
    return this.loadProfile(version)
  },
  openProjects() { wx.navigateTo({ url: '/pages-projects/plan-manager/index' }) },
  openSubscriptions() { wx.navigateTo({ url: '/pages-account/subscriptions/index' }) },
  openAbout() { wx.navigateTo({ url: '/pages-account/about/index' }) },
  openSettings() { wx.navigateTo({ url: '/pages-account/settings/index' }) },
  editProfile() {
    if (this.data.profileReady) wx.navigateTo({ url: '/pages-account/profile-detail/index' })
  }
}))
