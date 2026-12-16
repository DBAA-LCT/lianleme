// 作者：DBAA-LCT｜应用启动逻辑
const config = require('./config')
const tokenKey = 'token:' + config.API_BASE
const closedKey = 'account-closed:' + config.API_BASE
const accountRoute = 'pages-account/account-privacy/account-privacy'
const accountClosed = wx.getStorageSync(closedKey) === true

App({
  accountClosed,
  sessionVersion: 0,
  globalData: { token: accountClosed ? '' : wx.getStorageSync(tokenKey) || '', user: null },
  onShow() {
    if (this.accountClosed) wx.nextTick(() => this.showClosedAccount())
  },
  showClosedAccount(resetStack = false) {
    if (!this.accountClosed || this.openingClosedAccount) return
    const pages = getCurrentPages()
    if (!resetStack && pages[pages.length - 1]?.route === accountRoute) return
    this.openingClosedAccount = true
    wx.reLaunch({
      url: '/' + accountRoute,
      complete: () => { this.openingClosedAccount = false }
    })
  },
  getProfile() {
    if (this.profilePromise) return this.profilePromise
    const version = this.sessionVersion
    this.profilePromise = this.ensureLogin().then(async () => {
      if (!this.globalData.user) {
        const user = await require('./api/request').request('/me')
        if (version !== this.sessionVersion) throw new Error('登录已失效')
        this.globalData.user = user
      }
      return this.globalData.user
    }).finally(() => { if (version === this.sessionVersion) this.profilePromise = null })
    return this.profilePromise
  },
  ensureLogin(startAgain = false) {
    if (this.accountClosed && !startAgain) {
      this.showClosedAccount()
      return Promise.reject(Object.assign(new Error('账号已注销，请选择重新开始'), { code: 'ACCOUNT_CLOSED' }))
    }
    if (this.globalData.token) return Promise.resolve()
    if (this.loginPromise) return this.loginPromise
    const version = this.sessionVersion
    const restart = startAgain ? { start_again: true } : {}
    const login = config.DEV_LOGIN
      ? Promise.resolve().then(() => require('./api/request').request('/auth/dev', 'POST', { name: '本地体验', ...restart }, false))
      : new Promise((resolve, reject) => wx.login({ success: resolve, fail: reject }))
        .then(result => require('./api/request').request('/auth/wechat', 'POST', { code: result.code, ...restart }, false))
    this.loginPromise = login.then(result => {
      if (version !== this.sessionVersion) throw new Error('登录已失效')
      this.globalData.token = result.token
      this.globalData.user = result.user
      wx.setStorageSync(tokenKey, result.token)
    }).catch(error => {
      if (version === this.sessionVersion && error.code === 'ACCOUNT_CLOSED') {
        this.finishAccountDeletion(this.globalData.user?.id)
      }
      throw error
    }).finally(() => { if (version === this.sessionVersion) this.loginPromise = null })
    return this.loginPromise
  },
  finishAccountDeletion(userId) {
    const noteDrafts = require('./storage/note-drafts')
    noteDrafts.clearAccountNoteDrafts(userId)
    this.accountClosed = true
    this.sessionVersion++
    this.profilePromise = this.loginPromise = null
    this.globalData = { token: '', user: null }
    require('./services/checkin-reminders').clearCheckinReminders(this)
    try { wx.setStorageSync(closedKey, true) } catch (_) {}
    try { wx.removeStorageSync(tokenKey) } catch (_) {}
    if (userId) {
      const scope = `${config.API_BASE}:${userId}`
      try {
        for (const key of wx.getStorageInfoSync().keys) {
          if (key === `checkin-guide:${scope}`) noteDrafts.removeDraftFiles(wx.getStorageSync(key)?.record?.photos)
          if (key === `checkin-timer:${userId}` || key === `favorite-order:${scope}` || key === `checkin-reminder-outbox:${scope}` || key === `checkin-guide:${scope}` || key === `calendar-events:${scope}`
              || key.startsWith(`reminder-intent:${scope}:`) || key.startsWith(`reminder-checkbox:${scope}:`)) {
            wx.removeStorageSync(key)
          }
        }
      } catch (_) {}
    }
    this.showClosedAccount(true)
  },
  async startNewAccount() {
    await this.ensureLogin(true)
    wx.removeStorageSync(closedKey)
    this.accountClosed = false
    wx.reLaunch({ url: require('./utils/tab-gestures').HOME_TAB_PATH })
  }
})
