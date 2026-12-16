// 作者：DBAA-LCT｜打卡流程逻辑
const projectApi = require('../api/project-paths')
const api = require('../api/request')
const { lightImpact } = require('../utils/haptics')
const { createCheckinSound } = require('../utils/checkin-sound')
const { prefersReducedMotion } = require('../utils/motion-preference')
const { beijingTodayKey } = require('../utils/habit-calendar')
const { ownTodayCheckin, ownTodayNote, todayMedia } = require('../utils/today-posts')
const { listedAvatar, cachedDownload } = require('../storage/media-cache')
const { opensNoteAfterCheckin } = require('../utils/checkin-note-preference')

function promptFriendProfile(user, onDismiss) {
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

function repeatSubmission(page, projectId, date, timedEndedAt) {
  const key =
    'repeat-checkin:' +
    getApp().globalData.user?.id +
    ':' +
    projectId +
    (timedEndedAt ? ':timed' : '')
  const attempt = timedEndedAt || 'manual'
  const submissions = (page.repeatSubmissions ||= {})
  let pending = submissions[key]
  try {
    pending ||= wx.getStorageSync(key)
  } catch (_) {}
  if (pending?.date !== date || pending.attempt !== attempt) {
    pending = {
      date,
      attempt,
      id: Date.now().toString(36) + '-' + Math.random().toString(36).slice(2).padEnd(12, '0')
    }
  }
  submissions[key] = pending
  try {
    wx.setStorageSync(key, pending)
  } catch (_) {}
  return {
    id: pending.id,
    clear() {
      delete submissions[key]
      try {
        wx.removeStorageSync(key)
      } catch (_) {}
    }
  }
}

const checkinActions = {
  onReminderUpdated(event) {
    if (
      event &&
      event.detail &&
      typeof event.detail.enabled === 'boolean' &&
      this.reminderRenewals
    ) {
      this.reminderRenewals.updateChoice(
        event.detail.id,
        event.detail.enabled,
        event.detail.reminder
      )
      this.showProjects(this.data.projects)
    }
    return this.prepareReminderRenewals()
  },
  loadCardAvatars(card) {
    if (!card || card.isGuide || this.visible === false) return
    const media = todayMedia(this)
    const version = this.loadVersion
    for (const person of card.visibleUsers || []) {
      const url = person.avatar_url
      if (!url?.startsWith('/images/files/') || media.thumbnails.get(url) === person.avatar)
        continue
      cachedDownload(media.thumbnails, url, api.downloadThumbnail)
        .then(path => {
          if (
            this.visible === false ||
            version !== this.loadVersion ||
            todayMedia(this) !== media ||
            this.data.activeId !== card.id ||
            this.data.selectionDate !== media.day
          )
            return
          const users = this.data.activeCard[0]?.visibleUsers || []
          const index = users.findIndex(user => user.id === person.id && user.avatar_url === url)
          if (index >= 0 && users[index].avatar !== path) {
            this.setData({ [`activeCard[0].visibleUsers[${index}].avatar`]: path })
          }
        })
        .catch(() => {})
    }
  },
  presentProject(item) {
    const title = item.title || ''
    const note = ownTodayNote(item)
    const cardNote = note?.content || ''
    const users = item.today_users || []
    const names = users
      .slice(0, 2)
      .map(person => person.nickname || '微信用户')
      .join('、')
    const whoChecked = users.length
      ? names + (users.length > 2 ? '等 ' + users.length + ' 人' : '') + '已打卡'
      : '今天还没人打卡'
    const reminder = item.isGuide
      ? { reminderId: item.my_checkin && item.reminderChecked ? 'guide-reminder' : '' }
      : this.reminderRenewals?.cardState?.(item.id, getApp().globalData?.user?.id)
    const media = todayMedia(this)
    const visibleUsers = item.isGuide
      ? item.visibleUsers
      : users.slice(0, 3).map(person => ({
          ...person,
          avatar: listedAvatar(person, media)
        }))
    return {
      ...item,
      ...reminder,
      title,
      today_users: users,
      whoChecked,
      visibleUsers,
      can_manage_invite: item.can_manage_invite ?? item.can_invite,
      actionLabel: title.endsWith('么') ? title.slice(0, -1) : title,
      noteCheckinId: note?.id || '',
      noteActionLabel: cardNote.trim() || note?.image_urls?.length ? '编辑随笔' : '补写随笔',
      cardNote: cardNote.length > 72 ? cardNote.slice(0, 72) + '…' : cardNote
    }
  },
  async toggleFavorite(event) {
    if (this.data.favoriteBusyId) return
    const id = (event.detail && event.detail.id) || event.currentTarget.dataset.id
    const current = this.data.projects.find(item => item.id === id)
    if (!current) return
    this.setData({ favoriteBusyId: id })
    try {
      await api.request(
        projectApi.projectPath(id, '/favorite'),
        current.favorite ? 'DELETE' : 'POST'
      )
      this.projectMutationVersion = (this.projectMutationVersion || 0) + 1
      this.showProjects(
        this.data.projects.map(item =>
          item.id === id ? { ...item, favorite: !item.favorite } : item
        )
      )
    } catch (error) {
      api.errorToast(error)
    } finally {
      this.setData({ favoriteBusyId: '' })
    }
  },
  async prepareReminderRenewals({ refreshOnly = false } = {}) {
    if (typeof wx === 'undefined' || typeof wx.requestSubscribeMessage !== 'function') return
    const version = (this.reminderSettingsVersion = (this.reminderSettingsVersion || 0) + 1)
    try {
      await getApp().ensureLogin()
      const settings = await api.request('/reminders/config')
      if (version !== this.reminderSettingsVersion || this.visible === false) return
      this.reminderRenewals.configure(settings)
      this.showProjects(this.data.projects)
      if (refreshOnly) return
      await this.reminderRenewals.retry()
      if (this.visible !== false) this.showProjects(this.data.projects)
    } catch (_) {
      // 提醒配置失败时仍允许页面加载和打卡。
      if (!refreshOnly && version === this.reminderSettingsVersion)
        this.reminderRenewals.configure(null)
    }
  },
  prepareCheckinReminder(event) {
    if (this.data.selectionDate && this.data.selectionDate !== beijingTodayKey()) return
    if (this.data.actionBusy || this.data.cancelOpen || this.data.undoing || !this.reminderRenewals)
      return
    const id = event.detail && event.detail.id
    const project = this.data.projects.find(item => item.id === id)
    if (
      !project ||
      project.isGuide ||
      project.today_only ||
      !project.favorite ||
      project.checked_today
    )
      return
    this.reminderTickets = this.reminderTickets || {}
    this.reminderTickets[id] = this.reminderRenewals.begin(id)
  },
  async checkIn(event) {
    if (this.data.actionBusy || this.data.cancelOpen || this.data.undoing) return
    if (this.data.selectionDate && this.data.selectionDate !== beijingTodayKey()) {
      await this.load()
      wx.showToast({ title: '已更新今天的清单，请重新打卡', icon: 'none' })
      return
    }
    const id = (event.detail && event.detail.id) || event.currentTarget.dataset.id
    const project = this.data.projects.find(item => item.id === id)
    const repeat = event.detail?.repeat === true
    if (
      !project ||
      project.unplannedToday ||
      (repeat
        ? !project.checked_today || project.isGuide || project.my_checkin?.skipped
        : project.checked_today)
    )
      return
    const renewal = this.reminderTickets && this.reminderTickets[id]
    if (this.reminderTickets) delete this.reminderTickets[id]
    const skipped = event.detail?.skipped === true
    const duration = skipped ? undefined : event.detail?.durationSeconds
    const requestDate = beijingTodayKey()
    const body = duration
      ? {
          project_id: id,
          duration_seconds: duration,
          timed_date: event.detail.timedDate || requestDate,
          timed_ended_at: event.detail.timedEndedAt
        }
      : { project_id: id }
    if (skipped && event.detail.skipReason) body.skip_reason = event.detail.skipReason
    const submission = repeat
      ? repeatSubmission(this, id, event.detail.timedDate || requestDate, body.timed_ended_at)
      : null
    if (submission) {
      body.repeat_request_id = submission.id
      body.repeat_date = event.detail.timedDate || requestDate
    }
    this.setData({ actionBusy: true, activeActionId: id })
    let savedCheckin
    try {
      const werun = require('../utils/werun')
      const captureSteps = !skipped && !project.isGuide && werun.enabled(project)
      let stepFailure
      if (captureSteps)
        body.werun = await werun.capture(reason => {
          stepFailure = reason
        })
      const checkin = project.isGuide
        ? this.recordGuideCheckin(body, skipped)
        : await api.request(skipped ? '/checkins/skip' : '/checkins', 'POST', body)
      submission?.clear()
      if (skipped && checkin.skipped !== true) throw new Error('服务器未确认跳过，请刷新后查看')
      if (duration && checkin.duration_seconds === duration) this.onTimedCheckinSaved?.(id)
      const currentDate = beijingTodayKey()
      if (
        requestDate !== currentDate ||
        (checkin.local_date && checkin.local_date !== currentDate) ||
        (this.data.selectionDate && this.data.selectionDate !== currentDate)
      ) {
        // 按服务端确认的日期归属打卡，延迟响应不能更新次日卡片。
        // 跨日后其他待办和成员列表可能仍是昨天的数据，
        // 刷新整个列表，并跳过已过期的提醒预约。
        if (this.visible !== false) {
          await this.load()
          wx.showToast({
            title: renewal ? '记录已保存，日期已更新，请重新设置提醒' : '记录已保存，日期已更新',
            icon: 'none'
          })
        }
        return
      }
      if (renewal)
        this.reminderRenewals
          .afterCheckin(renewal, checkin)
          .then(result => {
            if (result.status === 'saved' && this.visible !== false) {
              this.reminderSettingsVersion = (this.reminderSettingsVersion || 0) + 1
              this.showProjects(this.data.projects)
            }
            if (result.status === 'declined') {
              this.reminderRenewals.updateChoice(id, false)
              if (this.visible !== false) this.showProjects(this.data.projects)
              api
                .request(projectApi.projectPath(id, '/reminder-choice'), 'PUT', { enabled: false })
                .then(() => {
                  if (this.visible !== false) this.prepareReminderRenewals()
                })
                .catch(() => {})
              if (this.visible !== false)
                wx.showToast({ title: '打卡已保存，未获授权，明天提醒没有开启', icon: 'none' })
            }
            if (result.status === 'pending' && this.visible !== false) {
              wx.showToast({ title: '打卡已保存，提醒将在联网后重试保存', icon: 'none' })
            }
          })
          .catch(() => {})
      if (this.visible !== false) {
        lightImpact()
        if (!checkin.skipped) {
          if (!this.checkinSound) this.checkinSound = createCheckinSound()
          this.checkinSound.play()
        }
      }
      // 先更新本地状态，让按钮立即展示完成反馈。
      const current = this.data.projects.find(item => item.id === id) || project
      const users = [...(current.today_users || [])]
      if (checkin.user && !users.some(person => person.id === checkin.user.id))
        users.push(checkin.user)
      const visibleUsers = users
        .slice(0, 3)
        .map(person => ({ ...person, avatar: listedAvatar(person, todayMedia(this)) }))
      const feedback =
        this.visible !== false &&
        typeof wx !== 'undefined' &&
        wx.getWindowInfo &&
        !prefersReducedMotion()
          ? new Promise(resolve => {
              this.finishResolve = resolve
            })
          : null
      this.setData({ finishingId: id }, () => {
        // 视图完成更新后再计时，保证反馈动画完整播放。
        if (feedback && this.finishResolve) {
          this.finishTimer = setTimeout(
            () => this.finishCheckinFeedback({ detail: { id } }),
            this.checkinFeedbackMs ?? 800
          )
        }
      })
      const previous = current.my_checkins || (current.my_checkin ? [current.my_checkin] : [])
      this.updateProject(id, {
        checked_today: true,
        my_checkin: checkin,
        my_checkins: [checkin, ...previous.filter(item => item.id !== checkin.id)],
        today_users: users,
        visibleUsers
      })
      if (feedback) await feedback
      if (this.visible !== false) {
        const completed = this.data.projects.find(item => item.id === id) || {
          ...project,
          my_checkin: checkin
        }
        if (captureSteps && checkin.werun_steps == null) {
          await werun.explainFailure(stepFailure || checkin.werun_error || 'server')
        }
        this.showCheckinPrompt?.(completed)
        if (this.data.feedOpen && this.data.feedProject?.id === id) await this.loadDrawer()
        savedCheckin = checkin
      }
    } catch (error) {
      if (error.statusCode >= 400 && error.statusCode < 500 && error.statusCode !== 408)
        submission?.clear()
      if (error.statusCode === 409 && this.visible !== false) {
        await this.load()
        const saved = this.data.projects.find(item => item.id === id)?.my_checkin
        if (
          !repeat &&
          !this.data.loadError &&
          saved &&
          saved.local_date === requestDate &&
          !!saved.skipped === skipped &&
          (!duration || saved.duration_seconds === duration)
        ) {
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
    } finally {
      this.setData({ actionBusy: false, activeActionId: '', finishingId: '' })
    }
    if (!savedCheckin || this.visible === false) return
    const openNote = () => {
      if (
        skipped ||
        savedCheckin.skipped ||
        project.isGuide ||
        !opensNoteAfterCheckin() ||
        this.visible === false ||
        this.data.feedOpen ||
        this.data.recordHistoryId ||
        this.data.checklistShare ||
        requestDate !== beijingTodayKey()
      )
        return
      const current = this.data.projects.find(item => item.id === id)
      if (ownTodayCheckin(current, savedCheckin.id)) this.openNoteEditor?.(current)
    }
    if (
      !repeat &&
      project.visibility === 'friends' &&
      promptFriendProfile(savedCheckin.user, openNote)
    )
      return
    openNote()
  },
  async cancelTodayCheckin(project, checkin = project.my_checkin) {
    if (this.data.selectionDate && this.data.selectionDate !== beijingTodayKey()) {
      await this.load()
      throw new Error('日期已更新，请查看今天的记录')
    }
    if (project.isGuide) this.clearGuideCheckin()
    else await api.request('/checkins/' + encodeURIComponent(checkin.id), 'DELETE')
    require('../storage/note-drafts').clearNoteDraft(getApp().globalData?.user?.id, checkin.id)
    if (this.modalDrafts) delete this.modalDrafts[checkin.id]
    const current = this.data.projects.find(item => item.id === project.id) || project
    const records = current.my_checkins || (current.my_checkin ? [current.my_checkin] : [])
    if (!records.some(item => item.id === checkin.id)) return
    const remaining = records.filter(item => item.id !== checkin.id)
    const posts = (current.posts || []).filter(post => post.id !== checkin.id)
    this.projectMutationVersion = (this.projectMutationVersion || 0) + 1
    if (remaining.length) {
      this.updateProject(project.id, {
        checked_today: true,
        my_checkin: remaining[0],
        my_checkins: remaining,
        posts
      })
      return
    }
    this.reminderSettingsVersion = (this.reminderSettingsVersion || 0) + 1
    if (!project.isGuide && this.reminderRenewals)
      this.reminderRenewals.updateChoice(project.id, false)
    if (this.reminderTickets) delete this.reminderTickets[project.id]
    const me = checkin.user?.id || getApp().globalData?.user?.id
    this.updateProject(project.id, {
      checked_today: false,
      my_checkin: null,
      my_checkins: [],
      posts,
      reminderChecked: false,
      reminderId: '',
      reminderAt: '',
      today_users: (current.today_users || []).filter(person => person.id !== me),
      visibleUsers: (current.visibleUsers || []).filter(person => person.id !== me)
    })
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

module.exports = { checkinActions }
