// 作者：DBAA-LCT｜个人资料交互逻辑
const api = require('../../api/request')
const { defaultAvatarFor } = require('../../utils/avatar')
const app = getApp()

const { shareToday } = require('../../utils/share-today')

Page({
  onShareAppMessage: shareToday,
  data: { profileReady: false, profileLoading: true, profileError: false, nickname: '', avatarPath: '', defaultAvatar: '',
    editingProfile: false, nicknameDraft: '', avatarDraftPath: '', saving: false,
    codeEnabled: false, requestingCode: false, loginCode: '', seconds: 0 },
  onLoad(query = {}) {
    this.demoMode = query.demo === '1'
    if (this.demoMode) wx.setNavigationBarTitle({ title: '个人资料 · 演示' })
    return this.loadProfile()
  },
  async loadProfile() {
    if (this.demoMode) return this.setData({
      nickname: '小练', defaultAvatar: defaultAvatarFor({ id: 'guide-profile' }),
      profileReady: true, profileLoading: false, profileError: false
    })
    this.setData({ profileLoading: true, profileError: false })
    try {
      await app.ensureLogin()
      const me = await api.request('/me')
      const source = me.avatar_url || ''
      let avatarPath = source
      if (source.startsWith('/images/files/')) {
        try { avatarPath = await api.downloadImage(source) } catch (_) { avatarPath = '' }
      }
      if (this.unloaded) return
      this.setData({ nickname: me.nickname, avatarPath, defaultAvatar: defaultAvatarFor(me), profileReady: true, profileLoading: false, codeEnabled: true })
    } catch (error) {
      if (!this.unloaded) this.setData({ profileLoading: false, profileError: true })
    }
  },
  onHide() { this.clearCode() },
  onUnload() { this.clearCode(); this.unloaded = true },
  clearCode() {
    this.codeRequest = null
    clearInterval(this.codeTimer)
    if (this.data.loginCode || this.data.requestingCode) {
      this.setData({ loginCode: '', seconds: 0, requestingCode: false })
    }
  },
  async getCode() {
    if (this.codeRequest || this.unloaded || !this.data.codeEnabled || this.demoMode) return
    const request = this.codeRequest = {}
    this.setData({ requestingCode: true })
    const started = Date.now()
    try {
      const { code, expires_in: ttl } = await api.request('/auth/web/code', 'POST', {})
      if (request !== this.codeRequest) return
      const deadline = started + ttl * 1000
      if (!/^\d{9}$/.test(code) || !(deadline > Date.now())) throw new Error('验证码不可用，请重新获取')
      this.setData({ loginCode: code.match(/.{3}/g).join(' '), requestingCode: false })
      let checking = false
      let nextCheck = Date.now() + 3000
      const tick = async () => {
        if (request !== this.codeRequest) return
        const seconds = Math.ceil((deadline - Date.now()) / 1000)
        if (seconds <= 0) return this.clearCode()
        this.setData({ seconds })
        if (checking || Date.now() < nextCheck) return
        checking = true
        nextCheck = Date.now() + 3000
        try {
          const state = await api.request('/auth/web/code/status', 'POST', { code })
          if (request === this.codeRequest && !state.active) this.clearCode()
        } catch (error) {
          if (request === this.codeRequest && error.statusCode === 401) this.clearCode()
        } finally { checking = false }
      }
      this.codeTimer = setInterval(tick, 1000)
      tick()
    } catch (error) {
      if (request !== this.codeRequest) return
      this.clearCode()
      api.errorToast(error)
    }
  },
  chooseAvatar(event) {
    if (!event.detail?.avatarUrl) return
    this.editProfile()
    this.onChooseAvatar(event)
  },
  editProfile() {
    if (!this.data.profileReady || this.data.saving || this.data.editingProfile) return
    this.clearCode()
    this.uploadedAvatar = null
    this.avatarChanged = false
    this.setData({ nicknameDraft: this.data.nickname, avatarDraftPath: this.data.avatarPath, editingProfile: true })
  },
  cancelProfile() {
    if (this.data.saving) return
    this.uploadedAvatar = null
    this.avatarChanged = false
    this.setData({ nicknameDraft: '', avatarDraftPath: '', editingProfile: false })
  },
  setNickname(event) { if (!this.data.saving) this.setData({ nicknameDraft: event.detail.value }) },
  onChooseAvatar(event) {
    const path = event.detail && event.detail.avatarUrl
    if (!path || !this.data.profileReady || !this.data.editingProfile || this.data.saving) return
    this.avatarChanged = true
    if (path !== this.data.avatarDraftPath) this.uploadedAvatar = null
    this.setData({ avatarDraftPath: path })
  },
  async save(event) {
    if (!this.data.profileReady || !this.data.editingProfile || this.data.saving) return
    const nickname = (event?.detail?.value?.nickname ?? this.data.nicknameDraft).trim()
    if (!nickname) return wx.showToast({ title: '昵称不能为空', icon: 'none' })
    if (this.demoMode) {
      this.setData({ nickname, avatarPath: this.data.avatarDraftPath, editingProfile: false })
      return wx.showToast({ title: '示例资料已保存', icon: 'none' })
    }
    this.setData({ saving: true })
    try {
      const update = { nickname }
      const avatarPath = this.data.avatarDraftPath
      if (this.avatarChanged) {
        if (!this.uploadedAvatar || this.uploadedAvatar.path !== avatarPath) {
          this.uploadedAvatar = { path: avatarPath, url: await api.upload(avatarPath) }
        }
        update.avatar_url = this.uploadedAvatar.url
      }
      await api.request('/me', 'PATCH', update)
      this.savedNickname = nickname
      if (app.globalData && app.globalData.user) app.globalData.user = { ...app.globalData.user, ...update }
      this.setData({ nickname, avatarPath: this.avatarChanged ? avatarPath : this.data.avatarPath,
        nicknameDraft: '', avatarDraftPath: '', editingProfile: false })
      this.uploadedAvatar = null
      this.avatarChanged = false
      wx.showToast({ title: '资料已保存', icon: 'none' })
    } catch (error) { api.errorToast(error) }
    finally { this.setData({ saving: false }) }
  }
})
