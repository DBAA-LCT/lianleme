// 作者：DBAA-LCT｜计划管理交互逻辑
const { HOME_TAB_PATH } = require('../../utils/tab-gestures')
const api = require('../../api/request')
const { getPlanProjects, getPlanEvents, importProjectUid, includePlanToday } = require('../../api/schedule')
const { scheduleLabel, isPlannedOn, planTimingOn } = require('../../models/schedule')
const { PlanTimeMode, planTimeLabel } = require('../../models/plan-item')
const { beijingTodayKey } = require('../../utils/habit-calendar')
const { guideProject, readCheckinGuide, saveCheckinGuide, clearGuideRecord } = require('../../utils/checkin-guide')
const { socialEnabled } = require('../../utils/social-mode')

const demoProjects = [
  { id: 'demo-walk', title: '散步', emoji: '🚶', visibility: 'private', schedule: { mode: 'daily', start_time: '18:00', end_time: '18:30' } },
  { id: 'demo-read', title: '读书', emoji: '📚', visibility: 'private', schedule: { mode: 'none' } }
]

function uidFromQuery(query) {
  const uid = query.replace(/[\s-]/g, '').toUpperCase()
  return /^[0-9A-F]{12}$/.test(uid) ? uid : ''
}

const { shareToday } = require('../../utils/share-today')

Page({
  onShareAppMessage: shareToday,
  data: {
    todayMode: false, demoMode: false, loading: true, loadError: false, busyId: '', query: '',
    projects: [], sections: [], noMatches: false, addedCount: 0, personalEvents: [], personalEventsError: false,
    uidMatchId: '', uidLoading: false, uidError: '', joinSuccess: null, guide: null, guideProject,
    socialEnabled: socialEnabled()
  },
  onLoad(query = {}) {
    if (query.demo === '1') {
      this.setData({
        demoMode: true, loading: false,
        personalEvents: [{ id: 'demo-event', title: '整理书桌', date: beijingTodayKey(), start: '19:00', end: '19:30' }]
      })
      this.showProjects(demoProjects)
      wx.setNavigationBarTitle({ title: '待办安排 · 演示' })
      return
    }
    this.setData({ todayMode: query.today === '1' })
    wx.setNavigationBarTitle({ title: this.data.todayMode ? '添加今日安排' : '待办安排' })
  },
  onShow() { return this.load() },
  onUnload() { this.unloaded = true; clearTimeout(this.uidTimer) },
  onPullDownRefresh() { return this.load().finally(() => wx.stopPullDownRefresh()) },
  async load() {
    if (this.data.demoMode) return this.showProjects()
    if (this.loadingProjects || this.data.busyId) return
    this.loadingProjects = true
    this.setData({ loading: !this.data.projects.length, loadError: false })
    try {
      const app = getApp()
      await app.ensureLogin()
      const projects = await getPlanProjects()
      const user = !this.data.todayMode
        ? app.globalData?.user || await app.getProfile?.().catch(() => null) : null
      if (!this.unloaded) {
        this.guideUserId = user?.id
        this.showProjects(projects)
        if (user?.id) await this.loadPersonalEvents()
      }
    } catch (error) {
      if (!this.unloaded) this.setData({ loadError: true })
    } finally {
      this.loadingProjects = false
      if (!this.unloaded) this.setData({ loading: false })
    }
  },
  async loadPersonalEvents() {
    if (this.data.demoMode) return
    if (!this.guideUserId || this.loadingPersonalEvents || this.unloaded) return
    this.loadingPersonalEvents = true
    this.setData({ personalEventsError: false })
    const today = beijingTodayKey()
    const end = new Date(Date.parse(`${today}T00:00:00Z`) + 13 * 86400000).toISOString().slice(0, 10)
    try {
      const events = await getPlanEvents(this.guideUserId, today, end)
      if (!this.unloaded) this.setData({ personalEvents: events.slice(0, 3) })
    } catch (_) {
      if (!this.unloaded) this.setData({ personalEventsError: true })
    } finally {
      this.loadingPersonalEvents = false
    }
  },
  openAgenda() {
    if (this.data.demoMode) return wx.navigateTo({ url: '/pages-account/getting-started/demo?feature=schedule' })
    wx.switchTab({ url: '/pages/calendar-timeline/index' })
  },
  showProjects(allProjects = this.planProjects || this.data.projects) {
    this.planProjects = allProjects
    const today = beijingTodayKey()
    const date = new Date(today + 'T00:00:00Z')
    const query = this.data.query.trim().toLocaleLowerCase()
    const matchesQuery = item => this.data.uidMatchId ? item.id === this.data.uidMatchId
      : (item.emoji + ' ' + item.title).toLocaleLowerCase().includes(query)
    const projects = allProjects.filter(item => !item.hidden &&
      (item.is_project_member !== false || (item.visibility === 'public' && item.included !== false)) &&
      (!item.today_only || (item.today_only >= today && !item.excluded_dates?.includes(item.today_only))))
    const matches = projects.filter(matchesQuery)
      .map(item => {
        const timing = planTimingOn(item, item.today_only || today)
        const upcomingDate = !item.today_only && !item.day_times?.[today] && !timing.start_time && !timing.deadline
          && Object.keys(item.day_times || {}).sort().find(key => key > today)
        const displayed = upcomingDate ? planTimingOn(item, upcomingDate) : timing
        const timeLabel = (upcomingDate ? upcomingDate + ' · ' : '') + planTimeLabel(displayed)
        return { ...item, scheduleLabel: item.today_only ? item.today_only + ' · 仅当天' :
          item.schedule?.mode && item.schedule.mode !== 'none' ? scheduleLabel(item.schedule) : '',
          timeMode: displayed.timeMode, plannedToday: isPlannedOn(item, today, date, today), timeLabel }
      })
    const sections = this.data.todayMode
      ? [{ id: 'today', title: '选择今天要做的事', empty: socialEnabled() ? '没有可添加的待办。可以新建待办或输入 UID。' : '没有可添加的待办。可以新建待办。', projects: matches.filter(item => !item.plannedToday && (!item.today_only || item.today_only === today)) }]
      : [
          { id: 'scheduled', title: '已安排', empty: '没有已安排的待办。', projects: matches.filter(item => item.timeMode !== PlanTimeMode.UNASSIGNED) },
          { id: 'unscheduled', title: '未安排', empty: '没有待安排的待办。', projects: matches.filter(item => item.timeMode === PlanTimeMode.UNASSIGNED) }
        ]
    const guide = !projects.some(item => item.visibility === 'public') && !this.data.uidMatchId && guideProject.title.includes(query)
      ? readCheckinGuide(this.guideUserId, today) : null
    this.setData({ projects, sections, noMatches: !this.data.todayMode && !!query && !matches.length,
      guide: projects.length && guide?.stage === 'available' ? null : guide })
  },
  setQuery(event) {
    clearTimeout(this.uidTimer)
    this.setData({ query: event.detail.value, uidMatchId: '', uidError: '', uidLoading: false })
    this.showProjects()
    if (socialEnabled() && !this.data.demoMode && uidFromQuery(this.data.query)) this.uidTimer = setTimeout(() => this.searchUid(), 320)
  },
  async searchUid() {
    clearTimeout(this.uidTimer)
    // 个人模式不提供通过 UID 加入待办的入口，保留代码供开关恢复。
    if (this.data.demoMode || !socialEnabled()) return
    const uid = uidFromQuery(this.data.query)
    if (!uid || this.data.uidMatchId || this.uidRequest?.uid === uid || this.data.busyId || this.unloaded) return
    const request = this.uidRequest = { uid }
    const current = () => !this.unloaded && this.uidRequest === request && uidFromQuery(this.data.query) === uid
    this.setData({ uidLoading: true, uidError: '' })
    try {
      await getApp().ensureLogin()
      if (!current()) return
      const { project_id: id, new_member: newMember } = await importProjectUid(uid)
      if (!current()) return
      const projects = await getPlanProjects()
      if (!current()) return
      this.setData({ uidMatchId: id })
      this.showProjects(projects)
      if (newMember && !this.data.todayMode) {
        const project = projects.find(item => item.id === id)
        this.setData({ joinSuccess: { id, title: project?.title || '待办', emoji: project?.emoji || '✨', color: project?.color || '' } })
      }
      if (this.data.todayMode && projects.some(project => project.id === id && isPlannedOn(project, beijingTodayKey()))) {
        this.setData({ addedCount: this.data.addedCount + 1 })
        wx.showToast({ title: '待办已加入今日安排', icon: 'success' })
      }
    } catch (error) {
      if (current()) this.setData({ uidError: error.statusCode === 404
        ? error.message === 'Not Found' ? 'UID 搜索服务尚未更新' : '找不到这个待办 UID'
        : '暂时无法查找 UID，请重试' })
    } finally {
      if (current()) this.setData({ uidLoading: false })
      if (this.uidRequest === request) this.uidRequest = null
    }
  },
  closeJoinSuccess() { this.setData({ joinSuccess: null }) },
  setJoinedRepeat() {
    const id = this.data.joinSuccess?.id
    if (!id) return
    this.setData({ joinSuccess: null })
    wx.navigateTo({ url: '/pages-projects/plan-schedule/index?id=' + encodeURIComponent(id) + '&edit=schedule' })
  },
  swallowJoinTouch() {},
  openSchedule(event) {
    if (this.data.busyId) return
    const { id } = event.currentTarget.dataset
    const url = '/pages-projects/plan-schedule/index?id=' + encodeURIComponent(id)
    if (!this.data.demoMode) return wx.navigateTo({ url })
    const project = this.planProjects.find(item => item.id === id)
    if (!project) return
    wx.navigateTo({
      url: url + '&demo=1',
      events: { demoProjectUpdated: updated => this.showProjects(this.planProjects.map(item => item.id === id ? updated : item)) },
      success: ({ eventChannel }) => eventChannel.emit('demoProject', project)
    })
  },
  openCreate() {
    if (this.data.busyId) return
    const url = '/pages-projects/create/create'
    if (!this.data.demoMode) return wx.navigateTo({ url })
    wx.navigateTo({
      url: url + '?demo=1',
      events: { demoProjectCreated: project => {
        this.setData({ query: '' })
        this.showProjects([...this.planProjects, { ...project, id: 'demo-' + this.planProjects.length }])
      } }
    })
  },
  addGuideProject() {
    const { guide } = this.data
    if (!guide || !this.guideUserId || this.loadingProjects) return
    try {
      if (guide.stage === 'available') {
        this.setData({ guide: saveCheckinGuide(this.guideUserId, { ...guide, stage: 'added' }) })
      }
      wx.switchTab({ url: HOME_TAB_PATH, fail: () => wx.showToast({ title: '请返回「今日」继续体验', icon: 'none' }) })
    } catch (error) { api.errorToast(error) }
  },
  exitGuideProject() {
    if (!this.guideUserId || !this.data.guide || this.data.guide.stage === 'available') return
    wx.showModal({
      title: '退出「打卡了么」？',
      content: '退出后会清除本机的演示打卡和随笔。',
      confirmText: '退出',
      success: ({ confirm }) => {
        if (!confirm || this.unloaded) return
        try {
          const guide = readCheckinGuide(this.guideUserId)
          if (!guide) return
          clearGuideRecord(this.guideUserId, guide, 'exited')
          this.showProjects()
          wx.showToast({ title: '已退出演示待办', icon: 'success' })
        } catch (error) { api.errorToast(error) }
      }
    })
  },
  finish() { if (!this.data.busyId) wx.navigateBack() },
  async updateProject(event) {
    if (this.data.demoMode) return
    const { id } = event.currentTarget.dataset
    const project = this.data.projects.find(item => item.id === id)
    if (!project || this.loadingProjects || this.data.busyId) return
    this.setData({ busyId: id })
    try {
      await includePlanToday(id)
      if (this.unloaded) return
      // Refresh history and overrides together after a successful change.
      const projects = await getPlanProjects()
      if (this.unloaded) return
      this.showProjects(projects)
      this.setData({ addedCount: this.data.addedCount + 1 })
      wx.showToast({ title: '已添加到今天', icon: 'success' })
    } catch (error) {
      if (!this.unloaded) api.errorToast(error)
    } finally {
      if (!this.unloaded) this.setData({ busyId: '' })
    }
  }
})
