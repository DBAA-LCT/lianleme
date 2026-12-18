// 作者：DBAA-LCT｜今日打卡事件、动画、跨日刷新与随笔引导
const { lightImpact } = require('../../utils/haptics')
const { createCheckinSound } = require('../../utils/checkin-sound')
const { prefersReducedMotion } = require('../../utils/motion-preference')
const { beijingTodayKey } = require('../../utils/habit-calendar')
const { ownTodayCheckin, todayMedia } = require('../../utils/today-posts')
const { listedAvatar } = require('../../storage/media-cache')
const { opensNoteAfterCheckin } = require('../../utils/checkin-note-preference')
const { socialEnabled } = require('../../utils/social-mode')
const werun = require('../../utils/werun')
const {
  prepareCheckin,
  belongsToToday,
  completionPatch,
  matchesFirstCheckin
} = require('../../models/checkin')
const { sessionFor } = require('./checkin-session')
const api = require('../../api/request')
const projectApi = require('../../api/project-paths')
const { saveCheckin } = require('../../services/checkin')

async function renewReminder(page, ticket, record, session) {
  const { status } = await page.reminderRenewals.afterCheckin(ticket, record)
  if (!session.current()) return
  if (status === 'saved' && page.visible !== false) {
    page.reminderSettingsVersion = (page.reminderSettingsVersion || 0) + 1
    page.showProjects(page.data.projects)
  }
  if (status === 'pending' && page.visible !== false) {
    wx.showToast({ title: '打卡已保存，提醒将在联网后重试保存', icon: 'none' })
  }
  if (status !== 'declined') return
  const id = ticket.projectId
  page.reminderRenewals.updateChoice(id, false)
  if (page.visible !== false) {
    page.showProjects(page.data.projects)
    wx.showToast({ title: '打卡已保存，未获授权，明天提醒没有开启', icon: 'none' })
  }
  await api.request(projectApi.reminderChoicePath(id), 'PUT', { enabled: false })
  if (session.current() && page.visible !== false) await page.prepareReminderRenewals()
}

async function handleCheckinError(page, command, error, session) {
  const { skipped, project } = command
  if (error.statusCode === 409 && page.visible !== false) {
    await page.load()
    if (!session.current() || page.visible === false) return
    const saved = page.data.projects.find(item => item.id === project.id)?.my_checkin
    if (!page.data.loadError && matchesFirstCheckin(command, saved)) {
      wx.showToast({
        title: skipped ? '已同步今天的跳过记录' : '已同步今天的打卡记录',
        icon: 'none'
      })
      return
    }
  }
  if (
    skipped &&
    (error.statusCode === 405 || (error.statusCode === 404 && error.message === 'Not Found'))
  ) {
    api.errorToast(new Error('服务更新后可使用今天跳过'))
  } else api.errorToast(error)
}

async function refreshAfterMidnight(page, ticket, session) {
  if (page.visible === false) return
  await page.load()
  if (!session.current() || page.visible === false) return
  wx.showToast({
    title: ticket ? '记录已保存，日期已更新，请重新设置提醒' : '记录已保存，日期已更新',
    icon: 'none'
  })
}

function promptFriendProfile(user, onDismiss, session) {
  if (!user?.id) return false
  const nickname = (user.nickname || '').trim()
  const missing = []
  if (!user.avatar_url) missing.push('头像')
  if (!nickname || nickname === '微信用户') missing.push('昵称')
  if (!missing.length) return false

  wx.showModal({
    title: '完善打卡资料',
    content: `设置${missing.join('和')}，好友就能在待办的打卡记录里认出你。`,
    confirmText: '去设置',
    cancelText: '稍后',
    success({ confirm }) {
      if (!session.current()) return
      if (!confirm) return onDismiss()
      const app = getApp()
      app.globalData.openProfileEditor = true
      wx.switchTab({
        url: '/pages/profile/profile',
        fail() {
          delete app.globalData.openProfileEditor
        }
      })
    },
    fail: onDismiss
  })
  return true
}

function beginFeedback(page, id, skipped) {
  if (page.visible !== false) {
    lightImpact()
    if (!skipped) {
      if (!page.checkinSound) page.checkinSound = createCheckinSound()
      page.checkinSound.play()
    }
  }
  const animate =
    page.visible !== false &&
    typeof wx !== 'undefined' &&
    wx.getWindowInfo &&
    !prefersReducedMotion()
  const feedback = animate
    ? new Promise(resolve => {
        page.finishResolve = resolve
      })
    : null
  page.setData({ finishingId: id }, () => {
    // 视图更新才开始计时。页面隐藏时 onHide 也会主动结束反馈。
    if (feedback && page.finishResolve) {
      page.finishTimer = setTimeout(
        () => page.finishCheckinFeedback({ detail: { id } }),
        page.checkinFeedbackMs ?? 800
      )
    }
  })
  return feedback
}

async function showCompletion(page, project, { record, stepWarning }, session) {
  const { id } = project
  const current = page.data.projects.find(item => item.id === id) || project
  const patch = completionPatch(current, record)
  const visibleUsers = patch.today_users.slice(0, 3).map(person => ({
    ...person,
    avatar: listedAvatar(person, todayMedia(page))
  }))
  const feedback = beginFeedback(page, id, record.skipped)
  // 先更新卡片，再等待完成动画，避免切到后台时按钮仍停在未打卡状态。
  page.updateProject(id, { ...patch, visibleUsers })
  if (feedback) await feedback
  if (!session.current() || page.visible === false) return
  if (stepWarning) {
    await werun.explainFailure(stepWarning)
    if (!session.current() || page.visible === false) return
  }
  const completed = page.data.projects.find(item => item.id === id) || {
    ...project,
    my_checkin: record
  }
  page.showCheckinPrompt?.(completed)
  if (page.data.feedOpen && page.data.feedProject?.id === id) await page.loadDrawer()
}

function offerNote(page, { skipped, project, repeat, requestDate }, record, session) {
  const openNote = () => {
    if (
      skipped ||
      record.skipped ||
      project.isGuide ||
      !session.current() ||
      !opensNoteAfterCheckin() ||
      page.visible === false ||
      page.data.feedOpen ||
      page.data.recordHistoryId ||
      page.data.checklistShare ||
      requestDate !== beijingTodayKey()
    )
      return
    const current = page.data.projects.find(item => item.id === project.id)
    if (ownTodayCheckin(current, record.id)) page.openNoteEditor?.(current)
  }
  if (
    !repeat &&
    socialEnabled() &&
    project.visibility === 'friends' &&
    promptFriendProfile(record.user, openNote, session)
  )
    return
  openNote()
}

module.exports = {
  async checkIn(event) {
    if (this.data.actionBusy || this.data.cancelOpen || this.data.undoing || this.unloaded) return
    const session = sessionFor(this)
    const today = beijingTodayKey()
    if (this.data.selectionDate && this.data.selectionDate !== today) {
      await this.load()
      if (session.current()) wx.showToast({ title: '已更新今天的清单，请重新打卡', icon: 'none' })
      return
    }
    const id = event.detail?.id || event.currentTarget.dataset.id
    const project = this.data.projects.find(item => item.id === id)
    const command = prepareCheckin(project, event.detail, today)
    if (!command) return
    const ticket = this.reminderTickets?.[id]
    if (this.reminderTickets) delete this.reminderTickets[id]
    this.setData({ actionBusy: true, activeActionId: id })
    let saved
    try {
      const result = project.isGuide
        ? { record: this.recordGuideCheckin(command.body, command.skipped) }
        : await saveCheckin(command, session, (this.repeatSubmissions ||= {}))
      if (!result || !session.current()) return
      const { record } = result
      const duration = command.body.duration_seconds
      if (duration && record.duration_seconds === duration) this.onTimedCheckinSaved?.(id)
      if (!belongsToToday(today, record.local_date, this.data.selectionDate, beijingTodayKey())) {
        await refreshAfterMidnight(this, ticket, session)
        return
      }
      // 续订失败由提醒队列处理，不能阻塞打卡成功反馈。
      if (ticket) renewReminder(this, ticket, record, session).catch(() => {})
      await showCompletion(this, project, result, session)
      saved = record
    } catch (error) {
      if (session.current()) await handleCheckinError(this, command, error, session)
    } finally {
      if (!this.unloaded) this.setData({ actionBusy: false, activeActionId: '', finishingId: '' })
    }
    if (saved && session.current() && this.visible !== false)
      offerNote(this, command, saved, session)
  },
  finishCheckinFeedback(event) {
    if (event.detail.id !== this.data.finishingId || !this.finishResolve) return
    if (this.finishTimer) {
      clearTimeout(this.finishTimer)
      this.finishTimer = null
    }
    const resolve = this.finishResolve
    this.finishResolve = null
    resolve()
  }
}
