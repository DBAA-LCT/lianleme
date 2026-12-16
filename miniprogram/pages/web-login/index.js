// 作者：DBAA-LCT｜扫码仅登记，须本人确认后电脑才能登录
const { request } = require('../../api/request')

Page({
  data: { ready: false, busy: false, message: '正在检查登录请求…' },
  async onLoad(options) {
    this.scene = options.scene
    if (!/^[a-f0-9]{32}$/.test(this.scene)) {
      this.setData({ message: '请使用微信扫描电脑上的小程序码' })
      return
    }
    try {
      await getApp().ensureLogin()
      await this.submit('scan')
      this.setData({ ready: true, message: '仅在你本人操作的电脑上登录。确认后，该电脑可以查看你的昵称和计划，有效期为 12 小时。' })
    } catch (error) {
      this.setData({ message: error.message })
    }
  },
  submit(action) {
    return request('/auth/web/decision', 'POST', { scene: this.scene, action })
  },
  async decide(event) {
    if (!this.data.ready || this.data.busy) return
    this.setData({ busy: true })
    const action = event.currentTarget.dataset.action
    try {
      await this.submit(action)
      this.setData({ ready: false, message: action === 'confirm' ? '已确认，请返回电脑查看' : '已取消登录' })
    } catch (error) {
      this.setData({ message: error.message, ready: ![409, 410].includes(error.statusCode) })
    } finally {
      this.setData({ busy: false })
    }
  },
  back() {
    wx.reLaunch({ url: '/pages/spider-track-preview/index' })
  }
})
