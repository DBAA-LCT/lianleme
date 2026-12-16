// 作者：DBAA-LCT｜邀请码逻辑
const projectApi = require('../api/project-paths')
const api = require('../api/request')
const { HOME_TAB_PATH } = require('./tab-gestures')

let active = false

async function openInviteCode(refreshHome) {
  if (active) return
  active = true
  try {
    const { confirm, content } = await new Promise((resolve, reject) => wx.showModal({
      title: '用待办 UID 加入',
      editable: true,
      placeholderText: '例如 A1B2-C3D4-E5F6',
      confirmText: '加入打卡',
      success: resolve,
      fail: reject
    }))
    if (!confirm) return
    const credential = (content || '').replace(/[\s-]/g, '')
    if (!/^[a-fA-F0-9]{12}$/.test(credential)) {
      wx.showToast({ title: '请输入 12 位待办 UID', icon: 'none' })
      return
    }
    wx.showLoading({ title: '正在加入…', mask: true })
    let joined
    try {
      joined = await api.request(projectApi.joinInvite, 'POST', { credential })
    } finally {
      wx.hideLoading()
    }
    getApp().globalData.joinedProjectId = joined.project_id
    if (joined.new_member) {
      const choice = await new Promise((resolve, reject) => wx.showModal({ title: '加入成功',
        content: '可在日程中查看待办的时间安排，并调整自己的重复周期。',
        confirmText: '去设置', cancelText: '暂不设置', success: resolve, fail: reject }))
      if (choice.confirm) {
        wx.navigateTo({ url: '/pages-projects/plan-schedule/index?id=' + encodeURIComponent(joined.project_id) + '&edit=schedule' })
        return
      }
    } else wx.showToast({ title: '已加入主页', icon: 'success' })
    if (refreshHome) await refreshHome()
    else wx.switchTab({ url: HOME_TAB_PATH })
  } catch (error) {
    api.errorToast(error)
  } finally {
    active = false
  }
}

module.exports = { openInviteCode }
