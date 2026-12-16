// 作者：DBAA-LCT｜关于页面交互逻辑
const guideVersion = require('../../utils/release-notes-version')

Page({
  data: { version: '暂未提供', guideVersion },
  onLoad() {
    try {
      const info = wx.getAccountInfoSync()
      const version = info && info.miniProgram && info.miniProgram.version
      if (version) this.setData({ version })
    } catch (error) {}
  },
  openReleaseNotes() {
    wx.navigateTo({ url: '/pages-account/release-notes/index' })
  },
  openPrivacy() {
    if (typeof wx.openPrivacyContract !== 'function') {
      wx.showToast({ title: '当前微信版本暂不支持', icon: 'none' })
      return
    }
    wx.openPrivacyContract({ fail: () => wx.showToast({ title: '隐私指引暂不可用', icon: 'none' }) })
  }
})
