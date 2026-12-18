// 作者：DBAA-LCT｜清单分享逻辑
const api = require('../../api/request')
const { beijingTodayKey } = require('../../utils/habit-calendar')
const { validShareId } = require('../../utils/shared-note')
const { HOME_TAB_PATH, tabIndexFor, syncPageTab } = require('../../utils/tab-gestures')
const { socialEnabled } = require('../../utils/social-mode')

const tabIndex = tabIndexFor(HOME_TAB_PATH)

module.exports = {
  openChecklistShare() {
    // 个人模式隐藏清单分享入口，保留原有实现以便开关打开后恢复。
    if (!socialEnabled()) return
    const {
      projects: availableProjects,
      selectionDate,
      refreshing,
      loadError,
      undoing,
      actionBusy
    } = this.data
    if (refreshing || loadError || undoing || actionBusy || selectionDate !== beijingTodayKey())
      return
    const projects = availableProjects
      .filter(item => !item.isGuide && !item.unplannedToday)
      .map(({ id, title }) => ({ id, title }))
    if (projects.length)
      this.setData(
        {
          checklistShare: {
            date: selectionDate,
            projects,
            selected: [],
            rows: Math.ceil(projects.length / 2)
          }
        },
        () => syncPageTab(this, tabIndex)
      )
  },
  selectChecklistShare({ detail: { value } }) {
    this.updateChecklistSelection(value)
  },
  toggleAllChecklistProjects() {
    const { checklistShare } = this.data
    if (!checklistShare) return
    const { projects, selected } = checklistShare
    this.updateChecklistSelection(
      selected.length === projects.length ? [] : projects.map(item => item.id)
    )
  },
  updateChecklistSelection(value) {
    const { checklistShare } = this.data
    if (!checklistShare) return
    clearTimeout(this.checklistShareTimer)
    this.checklistShareAttempt = null
    const selected = new Set(value)
    const projects = checklistShare.projects.map(item => ({
      ...item,
      checked: selected.has(item.id)
    }))
    this.setData({
      checklistShare: { ...checklistShare, projects, selected: value, shareId: '', error: '' }
    })
    if (value.length) this.checklistShareTimer = setTimeout(() => this.prepareChecklistShare(), 240)
  },
  resetChecklistShare() {
    clearTimeout(this.checklistShareTimer)
    this.checklistShareAttempt = null
    this.setData({ checklistShare: null }, () => syncPageTab(this, tabIndex))
  },
  async prepareChecklistShare() {
    clearTimeout(this.checklistShareTimer)
    const { checklistShare } = this.data
    if (!checklistShare || this.checklistShareAttempt || checklistShare.shareId) return
    if (checklistShare.date !== beijingTodayKey()) {
      this.resetChecklistShare()
      return wx.showToast({ title: '今日清单已更新，请重新选择', icon: 'none' })
    }
    const projects = checklistShare.projects
      .filter(item => checklistShare.selected.includes(item.id))
      .map(({ id }) => ({ id }))
    if (!projects.length) return
    const attempt = (this.checklistShareAttempt = {})
    this.setData({ checklistShare: { ...checklistShare, error: '' } })
    try {
      const { id } = await api.request('/me/plan/shares', 'POST', {
        date: checklistShare.date,
        projects,
        allow_friend_join: socialEnabled()
      })
      if (this.checklistShareAttempt !== attempt) return
      if (!validShareId(id)) throw new Error('无法准备分享')
      this.setData({ checklistShare: { ...checklistShare, shareId: id, error: '' } })
    } catch (error) {
      if (this.checklistShareAttempt === attempt) {
        this.setData({
          checklistShare: { ...checklistShare, error: error.message || '暂时无法准备分享' }
        })
      }
    } finally {
      if (this.checklistShareAttempt === attempt) this.checklistShareAttempt = null
    }
  }
}
