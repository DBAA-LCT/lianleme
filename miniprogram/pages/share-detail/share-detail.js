// 作者：DBAA-LCT｜分享详情交互逻辑
const { sharedNoteUrl } = require('../../utils/shared-note')

// Older WeChat cards still point to this route.
const { shareToday } = require('../../utils/share-today')

Page({
  onShareAppMessage: shareToday,
  onLoad(query = {}) { this.destination = sharedNoteUrl(query.id) },
  onReady() { wx.reLaunch({ url: this.destination }) }
})
