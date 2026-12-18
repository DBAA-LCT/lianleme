// 作者：DBAA-LCT｜头像设置交互逻辑
const api = require('../../api/request')
const { defaultAvatarFor } = require('../../utils/avatar')
const { HOME_TAB_PATH } = require('../../utils/tab-gestures')
const { validShareId, sharedNoteUrl } = require('../../utils/shared-note')
const { socialEnabled } = require('../../utils/social-mode')
const app = getApp()

const { shareToday } = require('../../utils/share-today')

Page({
  onShareAppMessage: shareToday,
  data: { loading: true, error: '', avatarPath: '', defaultAvatar: '', nickname: '', saving: false,
    socialEnabled: socialEnabled() },
  onLoad(query = {}) {
    this.alive = true
    this.returnToEditor = query.returnToEditor === '1'
    this.destination = validShareId(query.shareId) ? sharedNoteUrl(query.shareId) : HOME_TAB_PATH
    return this.load()
  },
  onUnload() { this.alive = false },
  async load() {
    this.setData({ loading: true, error: '' })
    try {
      this.profile = await app.getProfile()
      if (!this.alive) return
      if (this.profile.avatar_url) await this.continueToDestination()
      else this.setData({ loading: false, defaultAvatar: defaultAvatarFor(this.profile), nickname: this.profile.nickname || '' })
    } catch (error) {
      if (this.alive) this.setData({ loading: false, error: error.message || '暂时无法加载资料' })
    }
  },
  chooseAvatar(event) {
    const path = event.detail && event.detail.avatarUrl
    if (!path || this.data.saving) return
    if (path !== this.data.avatarPath) this.uploadedAvatar = null
    this.setData({ avatarPath: path })
  },
  continueToDestination() {
    if (this.returnToEditor) {
      return new Promise((resolve, reject) => wx.navigateBack({
        success: resolve,
        fail: () => reject(new Error('暂时无法返回，请重试'))
      }))
    }
    return new Promise((resolve, reject) => wx.reLaunch({
      url: this.destination,
      success: resolve,
      fail: () => reject(new Error('暂时无法进入，请重试'))
    }))
  },
  async save() {
    if (!this.profile || !this.data.avatarPath || this.data.saving) return
    this.setData({ saving: true })
    try {
      if (!this.profile.avatar_url) {
        if (!this.uploadedAvatar) this.uploadedAvatar = await api.upload(this.data.avatarPath)
        if (!this.alive) return
        this.profile = await api.request('/me', 'PATCH', {
          nickname: this.profile.nickname,
          avatar_url: this.uploadedAvatar
        })
        app.globalData.user = this.profile
      }
      if (this.alive) await this.continueToDestination()
    } catch (error) {
      if (this.alive) api.errorToast(error)
    } finally {
      if (this.alive) this.setData({ saving: false })
    }
  }
})
