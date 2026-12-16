// 作者：DBAA-LCT｜首页交互逻辑
const { HOME_TAB_PATH } = require('../../utils/tab-gestures')

Page({
  onLoad({ project: projectId, reminder } = {}) {
    if (reminder) {
      getApp().globalData.reminderProjectId = reminder
      return wx.switchTab({ url: HOME_TAB_PATH })
    }
    if (projectId) {
      return wx.redirectTo({ url: '/pages-history/habit-detail/habit-detail?id=' + encodeURIComponent(projectId) })
    }
    return wx.switchTab({ url: HOME_TAB_PATH })
  }
})
