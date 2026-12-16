// 作者：DBAA-LCT｜账号隐私交互逻辑
const api = require('../../api/request')
const config = require('../../config')
const app = getApp()

const { shareToday } = require('../../utils/share-today')

Page({
  onShareAppMessage: shareToday,
  data: { closed: false, deleting: false, restarting: false, error: '' },
  onLoad() { this.setData({ closed: app.accountClosed }) },
  confirmDeletion() {
    if (this.data.closed || this.data.deleting || this.confirming) return
    this.confirming = true
    wx.showModal({
      title: '确认注销账号？',
      content: '你的资料和打卡记录将被删除，注销后无法恢复。',
      confirmText: '确认注销', cancelText: '取消', confirmColor: '#A33838',
      success: ({ confirm }) => { if (confirm) return this.deleteAccount() },
      complete: () => { this.confirming = false }
    })
  },
  async deleteAccount() {
    if (this.data.closed || this.data.deleting) return
    this.setData({ deleting: true, error: '' })
    try {
      const { id: userId } = await app.getProfile()
      if (!userId) throw new Error('无法确认当前账号，请重试')
      const body = { confirmation: '注销账号' }
      if (!config.DEV_LOGIN) {
        body.code = await new Promise((resolve, reject) => wx.login({
          success: result => result.code ? resolve(result.code) : reject(new Error('微信身份确认失败，请重试')),
          fail: () => reject(new Error('微信身份确认失败，请重试'))
        }))
      }
      await api.request('/me', 'DELETE', body, true, false)
      this.setData({ closed: true })
      app.finishAccountDeletion(userId)
    } catch (error) {
      this.setData({ error: error.message || '暂时无法注销，请重试。' })
    } finally {
      this.setData({ deleting: false })
    }
  },
  async startAgain() {
    if (this.data.restarting) return
    this.setData({ restarting: true, error: '' })
    try {
      await app.startNewAccount()
    } catch (error) {
      this.setData({ error: error.message || '暂时无法重新开始，请重试。' })
    } finally {
      this.setData({ restarting: false })
    }
  }
})
