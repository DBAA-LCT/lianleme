// 作者：DBAA-LCT｜今日待办交互逻辑
const projectApi = require('../../api/project-paths')
const { feedMethods, topicVoteOptionLimit } = require('./feed')
const checklistShare = require('./checklist-share')
const { withSeasonalTheme } = require('../../utils/seasonal-theme')
const { HOME_TAB_PATH, tabIndexFor, syncPageTab } = require('../../utils/tab-gestures')
const api = require('../../api/request')
const { beijingTodayKey } = require('../../utils/habit-calendar')
const { getPlanProjects, includePlanToday, excludePlanToday } = require('../../api/schedule')
const { isPlannedOn, planTimingOn } = require('../../models/schedule')
const { orderKey, orderFavorites } = require('../../utils/favorite-order')
const { checkinTimer } = require('../../utils/checkin-timer')
const { publicAsset } = require('../../utils/public-asset')
const { checkinRemindersFor } = require('../../services/checkin-reminders')
const checkinFeedback = require('./checkin-feedback')
const { prefersReducedMotion } = require('../../utils/motion-preference')
const { isNiumaClockLinkEnabled } = require('../../utils/niuma-clock-preference')
const {
  guideProject,
  checkinId: guideCheckinId,
  readCheckinGuide,
  saveCheckinGuide,
  clearGuideRecord,
  guideCard
} = require('../../utils/checkin-guide')
const { defaultSkipReason } = require('../../utils/skip-reason')
const latestRelease = require('../../utils/current-release')
const { shareToday } = require('../../utils/share-today')
const { socialEnabled } = require('../../utils/social-mode')
const { shouldShowSocialNotice, markSocialNoticeShown } = require('../../utils/social-notice')
const themeTransition = require('./theme-transition')
const checkinRecords = require('./checkin-records')
const reminderEditor = require('./reminder-editor')
const todayCards = require('./today-cards')

const tabIndex = tabIndexFor(HOME_TAB_PATH)
Page(withSeasonalTheme({
  onShareAppMessage(event) {
    const shareId = socialEnabled() ? this.data.checklistShare?.shareId : ''
    if (event?.from !== 'button' || event.target?.id !== 'send-checklist-share' || !shareId
        || this.data.checklistShare.date !== beijingTodayKey()) return shareToday()
    return {
      title: '分享我的今日清单',
      path: '/pages-projects/checklist-share/index?id=' + shareId,
      imageUrl: publicAsset('brand/share-posters/study.jpg')
    }
  },
  ...checkinFeedback,
  ...checkinTimer,
  checkinFeedbackMs: 1080,
  data: {
    latestRelease,
    emptyTodayArt: publicAsset('illustrations/today-planning.png'),
    timelineArt: publicAsset('illustrations/journal-timeline.png'),
    muscleArt: publicAsset('completed-projects/muscle-flex.png'),
    topInset: 78, navTitleCenter: 62, projects: [], activeCard: [], activeId: '', cardTints: {}, selectionDate: '', todayPlanIds: {},
    loading: true, refreshing: false, loadError: false, undoing: false, reversingId: '', guide: null,
    christmasProgress: null, themeTransition: null, christmasGreetingOpen: false,
    feedOpen: false, feedProject: null, feedPosts: [], feedLoading: false, feedError: false, deletingPostId: '',
    noteAnchor: '', todayTopic: null, topicDrawing: false, topicChoices: [], topicSelection: -1, topicSaving: false, topicError: '',
    topicPickerOpen: false,
    topicVote: null, topicVoting: false, topicVoteError: '',
    topicVoteDraft: null, topicVoteOptionLimit,
    topicQuota: null, customTopicOpen: false, customTopicText: '',
    canWriteTopicNote: false, canShareTopicNote: false, ownTopicNoteQuestion: '',
    sharedNote: false, sharedTarget: null, sharedTopic: '', sharedUnavailable: '', sharedJoining: false,
    recordHistoryId: '', noteEditor: null, niumaClockLinkEnabled: true,
    queueScrollTarget: '', awaitingQueueId: '', checkinTimer: null, timerText: '00:00:00',
    showUnplanned: false, unplannedCount: 0,
    checklistShare: null, hasShareableProjects: false, socialEnabled: socialEnabled(), socialNoticeOpen: false,
    reminderEditor: null,
    reminderAdding: false,
    cardSwitchMotion: 0, favoriteBusyId: '', actionBusy: false, activeActionId: '', finishingId: ''
  },
  onLoad(query = {}) {
    this.queueScrollTop = 0
    this.incomingShareId = query.shareId
    this.reminderRenewals = checkinRemindersFor(getApp(), api)
    this.resizeLayout = () => this.updateLayout()
    wx.onWindowResize(this.resizeLayout)
  },
  onReady() { syncPageTab(this, tabIndex); this.updateLayout() },
  ...themeTransition,
  ignoreDrawerShadeTouch() {},
  maybeShowSocialNotice() {
    if (this.data.socialNoticeOpen) return true
    if (!shouldShowSocialNotice()) return false
    this.setData({ socialNoticeOpen: true })
    return true
  },
  dismissSocialNotice() {
    markSocialNoticeShown()
    this.setData({ socialNoticeOpen: false })
  },
  onShow() {
    this.visible = true
    this.syncTimerClock()
    this.scheduleDayRefresh()
    const { globalData } = getApp()
    const noticeOpen = this.maybeShowSocialNotice()
    if (!noticeOpen && this.data.christmasSeason && !globalData?.christmasGreetingShown) {
      clearTimeout(this.christmasGreetingTimer)
      this.christmasGreetingTimer = setTimeout(() => this.showChristmasGreeting(), 160)
      this.christmasGreetingTimer?.unref?.()
    }
    this.reminderProjectId = globalData?.reminderProjectId
    if (this.reminderProjectId) delete globalData.reminderProjectId
    this.requestedPlanProjectId = this.reminderProjectId || globalData?.planCheckinProjectId
    if (this.requestedPlanProjectId) delete globalData.planCheckinProjectId
    this.setData({ reduceMotion: prefersReducedMotion(),
      niumaClockLinkEnabled: isNiumaClockLinkEnabled() })
    syncPageTab(this, tabIndex)
    this.prepareReminderRenewals()
    if (this.incomingShareId !== undefined) {
      this.sharedNoteId = this.incomingShareId
      this.incomingShareId = undefined
      this.setData({ sharedNote: true, feedLoading: true })
      return Promise.all([this.load(), this.loadDrawer()])
    }
    return this.load().then(() => {
      if (this.visible && (this.data.feedOpen || this.data.sharedNote)) return this.loadDrawer()
    })
  },
  onHide() {
    this.visible = false
    this.hideChristmasGreeting()
    this.clearThemeTransition()
    this.drawerObserver?.disconnect()
    if (this.data.cardSwitchMotion) this.setData({ cardSwitchMotion: 0 })
    if (this.data.checklistShare) this.resetChecklistShare()
    if (this.data.reminderEditor || this.data.recordHistoryId) this.setData({ reminderEditor: null, recordHistoryId: '' })
    clearTimeout(this.queueRevealTimer)
    if (this.data.awaitingQueueId) this.setData({ awaitingQueueId: '', queueScrollTarget: '' })
    this.pauseTimerClock()
    clearTimeout(this.dayRefreshTimer)
    clearTimeout(this.reminderRefreshTimer)
    this.requestedPlanProjectId = ''
    this.reminderProjectId = ''
    this.loadVersion = (this.loadVersion || 0) + 1
    this.feedVersion = (this.feedVersion || 0) + 1
    clearTimeout(this.reverseTimer)
    if (this.data.reversingId) this.setData({ reversingId: '' })
    this.checkinSound?.stop()
    this.finishCheckinFeedback({ detail: { id: this.data.finishingId } })
  },
  onUnload() {
    this.onHide()
    this.unloaded = true
    this.checkinSound?.destroy()
    wx.offWindowResize(this.resizeLayout)
  },

  scheduleDayRefresh() {
    clearTimeout(this.dayRefreshTimer)
    if (!this.visible) return
    const delay = Math.max(1000, Date.parse(beijingTodayKey() + 'T16:00:00Z') - Date.now() + 50)
    this.dayRefreshTimer = setTimeout(() => this.refreshForNewDay(), delay)
    this.dayRefreshTimer?.unref?.()
  },
  async refreshForNewDay() {
    if (!this.visible) return
    if (this.data.checklistShare && this.data.checklistShare.date !== beijingTodayKey()) this.resetChecklistShare()
    if (this.data.actionBusy || this.data.undoing || this.data.refreshing || this.data.noteEditor) {
      this.dayRefreshTimer = setTimeout(() => this.refreshForNewDay(), 1000)
      this.dayRefreshTimer?.unref?.()
      return
    }
    await this.load()
    if (this.visible && this.data.feedOpen) await this.loadDrawer()
    this.scheduleDayRefresh()
  },
  onPullDownRefresh() { return this.load().finally(() => wx.stopPullDownRefresh()) },
  async load() {
    const version = this.loadVersion = (this.loadVersion || 0) + 1
    this.setData({ refreshing: true, loading: !this.data.projects.length, loadError: false })
    try {
      const app = getApp()
      const session = app.sessionVersion
      await app.ensureLogin()
      if (version !== this.loadVersion || session !== app.sessionVersion) return
      const today = beijingTodayKey()
      if (today !== this.data.selectionDate) this.setData({ todayPlanIds: {} })
      this.todayPlanRequest = this.loadTodayPlan(version, today)
      const user = app.globalData.user?.id ? app.globalData.user : await api.request('/me')
      if (version !== this.loadVersion || session !== app.sessionVersion) return
      this.restoreCheckinTimer(user.id)
      app.globalData.user ||= user
      const order = wx.getStorageSync(orderKey(user.id))
      const items = await api.request(projectApi.collection)
      if (!await this.todayPlanRequest) throw new Error('今日安排加载失败')
      if (version !== this.loadVersion || session !== app.sessionVersion || app.globalData.user?.id !== user.id ||
          today !== beijingTodayKey()) return
      const available = orderFavorites(items.filter(item => !item.hidden && (!item.today_only || item.today_only === today)),
        Array.isArray(order) ? order : [])
      const ready = available.filter(item => this.data.todayPlanIds[item.id])
      this.unplannedProjects = available.filter(item => !this.data.todayPlanIds[item.id])
      let guide = readCheckinGuide(user.id, today)
      if (this.guideEligible && guide?.stage === 'available') {
        try {
          guide = saveCheckinGuide(user.id, { ...guide, stage: 'added', automatic: true })
        } catch (_) {
          // The example needs local storage. Keep Today usable if storage is unavailable.
          guide = null
        }
      }
      if (this.hasPublicProjects || (!this.guideEligible && (guide?.automatic || guide?.stage === 'available'))) guide = null
      this.guideUser = guide ? user : null
      this.setData({ guide })
      const hasGuideCard = guide && guide.stage !== 'available'
      if (hasGuideCard) ready.push(guideCard(guide, user))
      if (!hasGuideCard && this.data.checkinTimer?.id === guideProject.id) this.setCheckinTimer(null)
      const requestedId = this.requestedPlanProjectId
      this.requestedPlanProjectId = ''
      const fromReminder = requestedId && requestedId === this.reminderProjectId
      this.reminderProjectId = ''
      this.showProjects(ready, today, undefined, requestedId)
      const timer = this.data.checkinTimer
      if (timer?.stoppedAt) {
        const timedProject = ready.find(item => item.id === timer.id)
        const records = timedProject?.my_checkins || (timedProject?.my_checkin ? [timedProject.my_checkin] : [])
        if (records.some(row => Date.parse(row.timed_ended_at) === timer.stoppedAt &&
            row.duration_seconds === Math.floor((timer.stoppedAt - timer.startedAt) / 1000))) this.onTimedCheckinSaved(timer.id)
      }
      if (requestedId && !ready.some(item => item.id === requestedId)) {
        const target = fromReminder && items.find(item => item.id === requestedId)
        if (target && (!target.today_only || target.today_only === today)) {
          await this.offerTodayArrangement(target, today, version, session)
        } else wx.showToast({ title: '该待办已不可用', icon: 'none' })
      }
    } catch (error) {
      if (version === this.loadVersion) this.setData({ loadError: true })
    } finally {
      if (version === this.loadVersion) this.setData({ loading: false, refreshing: false })
    }
  },

  resumeOutsideTimer() {
    const target = this.outsideTimerProject
    if (!target || target.id !== this.data.checkinTimer?.id || this.data.refreshing || this.data.actionBusy) return
    return this.offerTodayArrangement(target, beijingTodayKey(), this.loadVersion, getApp().sessionVersion)
  },
  async offerTodayArrangement(target, day, version, session) {
    const current = () => this.visible && version === this.loadVersion && session === getApp().sessionVersion
    const confirmed = await new Promise(resolve => wx.showModal({
      title: '加入今日安排？', content: `「${target.title}」今天没有安排。加入今天后即可打卡，原有重复周期会保留。`,
      confirmText: '加入今天', cancelText: '暂不加入',
      success: result => resolve(result.confirm), fail: () => resolve(false)
    }))
    if (!confirmed || !current()) return
    if (day !== beijingTodayKey()) return wx.showToast({ title: '日期已更新，请重新打开提醒', icon: 'none' })
    try {
      await includePlanToday(target.id)
      if (!current()) return
      this.requestedPlanProjectId = target.id
      await this.load()
    } catch (error) {
      if (current()) {
        this.requestedPlanProjectId = target.id
        this.reminderProjectId = target.id
        api.errorToast(error)
      }
    }
  },

  async loadTodayPlan(version, today) {
    const projects = await getPlanProjects().catch(() => null)
    if (version !== this.loadVersion) return false
    this.todayPlanDate = projects ? today : ''
    this.hasPublicProjects = !!projects?.some(project => project.visibility === 'public')
    this.guideEligible = !!projects && !this.hasPublicProjects && !projects.some(project => project.is_project_member !== false)
    const date = new Date(today + 'T00:00:00Z')
    const planned = (projects || []).filter(project => isPlannedOn(project, today, date))
    this.todayPlanTimes = Object.fromEntries(planned.map(project => [project.id, planTimingOn(project, today)]))
    this.setData({ todayPlanIds: Object.fromEntries(planned.map(project => [project.id, true])) })
    return !!projects
  },

  ...todayCards,
  ...checkinRecords,
  ...reminderEditor,
  openProjects() { wx.navigateTo({ url: '/pages-projects/plan-manager/index' }) },
  openCreateProject() {
    if (this.data.undoing || this.data.actionBusy) return
    wx.navigateTo({ url: '/pages-projects/create/create?from=today', success: () => {
      if (this.data.feedOpen) this.closeFeed()
    } })
  },
  openNiumaClock() {
    if (!this.data.niumaClockLinkEnabled || !this.data.activeCard[0]?.niumaClockLinkLabel) return
    wx.navigateToMiniProgram({
      appId: 'wx21b86ba217ad0588',
      path: 'pages/index/index',
      fail(error) {
        if (!error.errMsg?.endsWith('cancel')) {
          wx.showToast({ title: '暂时无法打开牛马时钟', icon: 'none' })
        }
      }
    })
  },
  openGuideManagement() {
    wx.navigateTo({ url: '/pages-projects/plan-manager/index', success: () => this.closeFeed() })
  },
  recordGuideCheckin(body, skipped) {
    const guide = readCheckinGuide(this.guideUser?.id)
    if (!guide || guide.stage === 'available' || guide.record) throw new Error('示例待办状态已变化，请刷新重试')
    if (body.timed_date && body.timed_date !== guide.date) throw new Error('这段计时已跨过打卡日期，请重新开始计时')
    const { id, nickname, avatar_url } = this.guideUser
    const record = { id: guideCheckinId, ...(skipped ? {} : { user: { id, nickname: nickname || '你', avatar_url } }),
      created_at: new Date().toISOString(), local_date: guide.date,
      ...(skipped ? { skip_reason: body.skip_reason || defaultSkipReason(guideProject.title) } : {}),
      content: '', image_urls: [], skipped, duration_seconds: body.duration_seconds, timed_ended_at: body.timed_ended_at }
    const stage = guide.stage === 'viewed' || skipped ? guide.stage : 'checked'
    this.setData({ guide: saveCheckinGuide(id, { ...guide, stage, record }) })
    return record
  },
  clearGuideCheckin() {
    const userId = this.guideUser.id
    const guide = readCheckinGuide(userId)
    if (!guide?.record) throw new Error('示例打卡已更新，请刷新重试')
    this.setData({ guide: clearGuideRecord(userId, guide, guide.stage === 'viewed' ? 'viewed' : 'added') })
  },
  onCardReminderUpdated(event) {
    if (event.detail.id !== guideProject.id) return this.onReminderUpdated(event)
    const guide = readCheckinGuide(this.guideUser?.id)
    if (guide) {
      this.setData({ guide })
      this.updateProject(guideProject.id, { reminderChecked: !!guide.reminder })
    }
  },
  openInviteCode() {
    if (!socialEnabled()) return
    return require('../../utils/invite-code').openInviteCode(() => this.load())
  },
  openProjectInvite(event) {
    const project = this.data.activeCard[0]
    if ((project?.can_manage_uid || project?.can_manage_invite) && project.id === event.detail.id) {
      wx.navigateTo({ url: '/pages-projects/plan-schedule/index?id=' + encodeURIComponent(project.id) })
    }
  },
  shareCheckin(event) {
    const project = this.data.activeCard[0]
    const id = event.detail.id
    // 打卡分享是私密待办的邀请入口，个人模式下保留。
    if ((project?.can_share_checkins || project?.visibility === 'public') && id && id === project.my_checkin?.id) {
      wx.navigateTo({ url: '/pages-projects/share-preview/share-preview?id=' + encodeURIComponent(id) })
    }
  },
  ...feedMethods,
  updateLayout() {
    const { statusBarHeight } = wx.getWindowInfo()
    const capsule = wx.getMenuButtonBoundingClientRect()
    const topInset = capsule.bottom || (statusBarHeight || 0) + 32
    const navTitleCenter = topInset - (capsule.height || 32) / 2
    this.setData({ topInset, navTitleCenter })
  },

  selectProject(event) { this.switchProject(event.currentTarget.dataset.id) },
  toggleUnplanned() {
    const { actionBusy, favoriteBusyId, refreshing, undoing, unplannedCount, showUnplanned, projects } = this.data
    if (actionBusy || favoriteBusyId || refreshing || undoing || this.planMenuOpen || !unplannedCount) return
    this.setData({ showUnplanned: !showUnplanned })
    this.showProjects(projects)
  },
  ...checklistShare,
  async showProjectPlanMenu(event) {
    if (!this.visible || this.planMenuOpen || this.data.actionBusy || this.data.refreshing || this.data.undoing) return
    const { id } = event.currentTarget.dataset
    const target = this.data.projects.find(item => item.id === id && !item.isGuide)
    if (!target) return
    const version = this.loadVersion
    const today = beijingTodayKey()
    this.planMenuOpen = true
    try {
      await this.todayPlanRequest
      if (version !== this.loadVersion) return
      if (this.todayPlanDate !== today && !await this.loadTodayPlan(version, today)) {
        if (version === this.loadVersion) wx.showToast({ title: '安排加载失败，请重试', icon: 'none' })
        return
      }
      const planned = !!this.data.todayPlanIds[id]
      const { tapIndex } = await new Promise(resolve => wx.showActionSheet({
        itemList: [planned ? '移除今日安排' : '添加今日安排'],
        success: resolve,
        fail: () => resolve({})
      }))
      if (tapIndex !== 0 || version !== this.loadVersion) return
      if (today !== beijingTodayKey()) {
        this.todayPlanRequest = this.loadTodayPlan(version, beijingTodayKey())
        wx.showToast({ title: '日期已更新，请重新操作', icon: 'none' })
        return
      }
      if (planned) await excludePlanToday(id)
      else await includePlanToday(id)
      if (version !== this.loadVersion) return
      const todayPlanIds = { ...this.data.todayPlanIds }
      if (planned) delete todayPlanIds[id]
      else todayPlanIds[id] = true
      this.setData({ todayPlanIds })
      const items = this.data.projects.filter(item => !item.unplannedToday && item.id !== id)
      if (planned) {
        this.unplannedProjects = [target, ...(this.unplannedProjects || [])]
      } else {
        this.unplannedProjects = this.unplannedProjects.filter(item => item.id !== id)
        items.push({ ...target, unplannedToday: false })
      }
      this.showProjects(items)
      wx.showToast({ title: planned ? '已移除今日安排' : '已添加到今日安排', icon: 'none' })
    } catch (error) {
      if (version === this.loadVersion) api.errorToast(error)
    } finally {
      this.planMenuOpen = false
    }
  },
  switchProject(id) {
    if (this.data.actionBusy || this.data.favoriteBusyId || this.data.refreshing || this.data.undoing || !this.visible) return
    const { projects, activeId } = this.data
    const item = projects.find(project => project.id === id)
    if (!item || id === activeId) return
    this.finishSwitch(item)
  },
  finishSwitch(item) {
    // Alternate animation names so each selection restarts the transition on the same card component.
    const cardSwitchMotion = this.data.reduceMotion ? 0 : this.data.cardSwitchMotion === 1 ? 2 : 1
    this.setData({ activeCard: [item], activeId: item.id, reversingId: '', cardSwitchMotion,
      ...(this.data.activeId !== item.id ? { reminderEditor: null } : {}) })
    this.loadCardAvatars(item)
  }
}, null))
