// 作者：DBAA-LCT｜分享预览交互逻辑
const api = require('../../api/request')
const { defaultAvatarPathFor } = require('../../utils/avatar')
const { HOME_TAB_PATH } = require('../../utils/tab-gestures')
const { shareToday } = require('../../utils/share-today')
const { sharedNoteUrl } = require('../../utils/shared-note')
const { drawShareCard, pickSharePalette } = require('../utils/share-poster')
const app = getApp()

Page({
  data: { loading: true, error: '', record: null, options: { include_note: false, include_photo: false, show_streak: true },
    coverPath: '', rendering: false, renderError: '', shareId: '', preparing: false, saving: false, shareError: '' },
  onLoad(query = {}) {
    if (!query.id) return
    this.checkinId = query.id
    this.shareResource = query.kind === 'topic' ? 'topic-notes' : 'checkins'
    this.alive = true
    this.readyPromise = new Promise(resolve => { this.resolveReady = resolve })
    this.load()
  },
  onReady() {
    if (!this.checkinId) { wx.reLaunch({ url: HOME_TAB_PATH }); return }
    this.resolveReady()
  },
  onUnload() { this.alive = false; this.renderVersion = (this.renderVersion || 0) + 1 },
  async load() {
    if (this.loadingRequest) return
    this.loadingRequest = true
    this.setData({ loading: true, error: '', shareId: '', shareError: '', coverPath: '' })
    try {
      if (!this.checkinId) throw new Error('找不到这条打卡记录')
      await app.ensureLogin()
      const record = await api.request(this.sourcePath() + '/share-preview')
      const profile = await api.request('/me').catch(() => app.globalData?.user)
      const avatar = profile?.avatar_url
      if (!avatar) {
        const path = defaultAvatarPathFor(profile || { nickname: record.nickname })
        this.avatarPath = await api.downloadImage(path, false).catch(() => '')
      } else {
        this.avatarPath = avatar.startsWith('/images/files/')
          ? await api.downloadImage(avatar).catch(() => '')
          : avatar
      }
      if (!this.alive) return
      this.setData({ record, loading: false,
        options: { include_note: !record.joins_project && !!record.content,
          include_photo: !record.joins_project && !!record.image_url,
          ...(record.topic ? { include_topic: false } : {}), show_streak: true } })
      await this.render()
    } catch (error) {
      if (this.alive) this.setData({ loading: false, error: error.statusCode === 404 && error.message === 'Not Found'
        ? '分享服务尚未更新，请稍后重试' : error.message })
    } finally { this.loadingRequest = false }
  },
  sourcePath() {
    return '/' + (this.shareResource || 'checkins') + '/' + encodeURIComponent(this.checkinId)
  },
  canvasNode() {
    return Promise.resolve(this.readyPromise).then(() => new Promise((resolve, reject) => this.createSelectorQuery().select('#shareCanvas').fields({ node: true, size: true })
      .exec(results => results[0] && results[0].node ? resolve(results[0].node) : reject(new Error('卡片画布暂不可用，请重试'))))
    )
  },
  async render() {
    if (!this.data.record || this.data.rendering) return
    const version = this.renderVersion = (this.renderVersion || 0) + 1
    const options = { ...this.data.options }
    if (!this.sharePalette) this.sharePalette = pickSharePalette()
    this.setData({ rendering: true, renderError: '', shareId: '', coverPath: '', shareError: '' })
    try {
      const canvas = await this.canvasNode()
      let photo = ''
      if (options.include_photo && this.data.record.image_url) photo = await api.downloadImage(this.data.record.image_url)
      const cover = await drawShareCard(canvas, this.data.record, options, photo, this.avatarPath, this.sharePalette)
      if (!this.alive || version !== this.renderVersion) return
      this.setData({ coverPath: cover.path, rendering: false })
      await this.prepareShare()
    } catch (error) {
      if (this.alive && version === this.renderVersion) this.setData({ rendering: false, renderError: error.message })
    }
  },
  toggleOption(event) {
    if (this.data.rendering || this.data.preparing || this.data.saving) return
    const key = event.currentTarget.dataset.key
    if (!['include_note', 'include_photo', 'include_topic', 'show_streak'].includes(key)) return
    if (key === 'include_note' && !this.data.record.content || key === 'include_photo' && !this.data.record.image_url ||
        key === 'include_topic' && !this.data.record.topic) return
    this.setData({ options: { ...this.data.options, [key]: !this.data.options[key] } })
    this.render()
  },
  async prepareShare() {
    if (this.data.preparing || this.data.rendering || !this.data.coverPath || this.data.renderError) return
    const version = this.renderVersion
    this.setData({ preparing: true, shareError: '', shareId: '' })
    try {
      const share = await api.request(this.sourcePath() + '/shares', 'POST', this.data.options)
      if (this.alive && version === this.renderVersion) {
        this.setData({ shareId: share.id })
      }
    } catch (error) {
      if (this.alive && version === this.renderVersion) this.setData({ shareError: '分享暂时没准备好，点“准备分享”重试。' })
    } finally { if (this.alive && version === this.renderVersion) this.setData({ preparing: false }) }
  },
  onShareAppMessage(event) {
    if (event?.from !== 'button' || !this.data.shareId || this.data.rendering || this.data.renderError) return shareToday()
    return { title: '你' + this.data.record.title + '？我' + this.data.record.action_label + '。',
      path: sharedNoteUrl(this.data.shareId), imageUrl: this.data.coverPath }
  },
  previewImage() {
    const path = this.data.coverPath
    if (path && !this.data.rendering) wx.previewImage({ urls: [path] })
  },
  async saveCard() {
    if (!this.data.coverPath || this.data.rendering || this.data.saving || this.data.renderError) return
    this.setData({ saving: true })
    try {
      await new Promise((resolve, reject) => wx.saveImageToPhotosAlbum({ filePath: this.data.coverPath, success: resolve, fail: reject }))
      wx.showToast({ title: '已保存到相册', icon: 'success' })
    } catch (error) {
      const message = String(error.errMsg || '')
      if (/auth deny|auth denied|authorize|permission/i.test(message)) {
        wx.showModal({ title: '允许保存到相册', content: '开启相册权限后，就能把卡片保存到手机。', confirmText: '去设置',
          success: result => { if (result.confirm) wx.openSetting({}) } })
      } else if (!/cancel/i.test(message)) api.errorToast(new Error('图片保存失败，请重试'))
    } finally { if (this.alive) this.setData({ saving: false }) }
  }
})
