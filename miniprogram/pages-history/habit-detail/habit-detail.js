// 作者：DBAA-LCT｜待办详情交互逻辑
const projectApi = require('../../api/project-paths')
const api = require('../../api/request')
const { getPlanProjects } = require('../../api/schedule')
const { habitMetrics, monthlyTimeChart, timeWeeks, weeklyTimeChart } = require('./habit-metrics')
const { defaultAvatarFor } = require('../../utils/avatar')
const { chronologicalPosts } = require('../../utils/moment-order')
const { historyPostActions } = require('../../services/history-posts')
const { pad, calendarState, beijingDateParts, beijingTodayKey, checkinTimeRange } = require('../../utils/habit-calendar')
const { prefersReducedMotion } = require('../../utils/motion-preference')
const app = getApp()


const { shareToday } = require('../../utils/share-today')

Page({
  onShareAppMessage: shareToday,
  ...historyPostActions,
  data: {
    projectId: '', habit: null, year: 0, month: 0, selectedDate: '', selectedLabel: '',
    entries: [], cells: [], selectedEntry: null, selectedFuture: false, activeDays: 0,
    loading: true, loadError: false, calendarLoading: false, monthError: '',
    reduceMotion: false,
    dayPosts: [], dayLoading: false, dayError: false, deletingPostId: '', noteEditor: null,
    timeMode: 'month', timeChart: null, timeYears: [], timeYear: 0, timeYearIndex: 0, timeMonth: 1,
    timeWeekChart: null, timeWeekIndex: 0, timeWeekLoading: false, timeWeekError: false
  },
  selectTimeMode(event) {
    const mode = event.currentTarget.dataset.mode
    if (mode === this.data.timeMode) return
    this.setData({ timeMode: mode })
    if (mode === 'week' && !this.data.timeWeekChart && !this.data.timeWeekLoading) {
      return this.loadTimeWeeks()
    }
  },
  retryTimeWeek() {
    return this.loadTimeWeeks()
  },
  async loadTimeWeeks(today = beijingTodayKey()) {
    const request = this.timeWeekRequest = {}
    const { habit, projectId } = this.data
    const weeks = timeWeeks(today)
    const firstMonth = weeks[0].start.slice(0, 7)
    const lastMonth = today.slice(0, 7)
    const months = Object.keys(habit.monthly_duration_seconds || {}).sort()
      .filter(month => month >= firstMonth && month <= lastMonth && /^20/.test(month))
    this.setData({ timeWeekChart: null, timeWeekLoading: true, timeWeekError: false })
    try {
      const entries = await Promise.all(months.map(month => api.request('/me/checkins?month=' + month)))
      if (request !== this.timeWeekRequest) return
      const chart = weeklyTimeChart(entries.flat(), weeks, projectId)
      const index = weeks.findIndex(week => week.start <= today && today <= week.end)
      this.setData({ timeWeekChart: chart, timeWeekIndex: index, timeWeekLoading: false })
    } catch (error) {
      if (request === this.timeWeekRequest) this.setData({ timeWeekLoading: false, timeWeekError: true })
    }
  },
  selectTimeBar(event) {
    const index = Number(event.currentTarget.dataset.index)
    this.setData(this.data.timeMode === 'week' ? { timeWeekIndex: index } : { timeMonth: index + 1 })
  },
  selectTimeYear(event) {
    const timeYearIndex = Number(event.detail.value)
    const timeYear = this.data.timeYears[timeYearIndex]
    if (!timeYear) return
    this.setData({ timeYearIndex, timeYear, timeChart: monthlyTimeChart(this.data.habit.monthly_duration_seconds, timeYear) })
  },
  onCalendarDate(event) { return this.selectDay({ currentTarget: { dataset: { date: event.detail.date } } }) },
  onCalendarMonth(event) {
    if (this.data.calendarLoading) return
    const { year, month } = event.detail
    if (!Number.isInteger(year) || year < 2000 || year > 2099 || !Number.isInteger(month) || month < 1 || month > 12) return
    const now = beijingDateParts()
    const day = year === now.year && month === now.month ? now.day : 1
    return this.loadMonth(year, month, `${year}-${pad(month)}-${pad(day)}`)
  },
  onCalendarShift(event) { return this.shiftMonth({ currentTarget: { dataset: { delta: event.detail.delta } } }) },
  retryCalendarMonth() {
    if (this.data.calendarLoading || !this.calendarMonthRequest) return
    const { year, month, selectedDate } = this.calendarMonthRequest
    return this.loadMonth(year, month, selectedDate)
  },
  closeMomentMenus() {
    const posts = this.selectAllComponents ? this.selectAllComponents('moment-post') : []
    posts.forEach(post => post.closeMenu())
  },
  onPageScroll() { this.closeMomentMenus() },
  onMomentMenuOpen(event) {
    const posts = this.selectAllComponents ? this.selectAllComponents('moment-post') : []
    posts.forEach(post => { if (post.data.post.id !== event.detail.id) post.closeMenu() })
  },
  onMomentPreview(event) { this.previewDayPhotos({ currentTarget: { dataset: { postId: event.detail.id, photoIndex: event.detail.index } } }) },
  onMomentReaction(event) {
    const dayPosts = this.data.dayPosts.map(post => post.id === event.detail.id ? { ...post, ...event.detail } : post)
    this.dayCache = this.dayCache || {}
    this.dayCache[this.data.selectedDate] = dayPosts
    this.setData({ dayPosts })
  },
  onLoad(options) {
    const now = beijingDateParts()
    const today = `${now.year}-${pad(now.month)}-${pad(now.day)}`
    const requested = options.date || ''
    const parsed = /^20\d{2}-\d{2}-\d{2}$/.test(requested) ? new Date(requested + 'T00:00:00Z') : null
    const selectedDate = parsed && Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === requested && requested <= today
      ? requested : today
    this.setData({ projectId: options.id || '', year: Number(selectedDate.slice(0, 4)), month: Number(selectedDate.slice(5, 7)), selectedDate })
  },
  onShow() {
    this.setData({ reduceMotion: prefersReducedMotion() })
    if (this.data.projectId) this.load()
    else this.setData({ loading: false, loadError: true })
  },
  onHide() {
    this.loadVersion = (this.loadVersion || 0) + 1
    this.monthVersion = (this.monthVersion || 0) + 1
    this.dayVersion = (this.dayVersion || 0) + 1
    this.setData({ calendarLoading: false, dayLoading: false })
  },
  onUnload() {
    this.timeWeekRequest = null
    this.loadVersion = (this.loadVersion || 0) + 1
    this.monthVersion = (this.monthVersion || 0) + 1
    this.dayVersion = (this.dayVersion || 0) + 1
  },
  async loadDayPosts(date) {
    const version = this.dayVersion = (this.dayVersion || 0) + 1
    const today = beijingTodayKey()
    if (date > today) {
      this.setData({ dayPosts: [], dayLoading: false, dayError: false })
      return
    }
    const cached = this.dayCache && this.dayCache[date]
    if (cached) {
      this.setData({ dayPosts: cached, dayLoading: false, dayError: false })
      return
    }
    this.setData({ dayPosts: [], dayLoading: true, dayError: false })
    try {
      const posts = await api.request(projectApi.projectPath(this.data.projectId, '/checkins') + '?day=' + date + '&mine=true')
      const entries = this.data.entries.filter(entry => entry.project_id === this.data.projectId && entry.date === date)
      const selected = this.data.selectedEntry
      const records = new Map((entries.length ? entries : selected ? [selected] : []).map(entry => [entry.id, entry]))
      const ready = await Promise.all(chronologicalPosts(posts.filter(post => records.has(post.id))).map(async post => {
        const entry = records.get(post.id)
        const shareable = !!(entry.can_share_checkins || entry.shareable)
        let avatar = post.user.avatar_url || ''
        if (avatar.startsWith('/images/files/')) {
          try {
            this.avatarCache = this.avatarCache || {}
            if (!this.avatarCache[avatar]) this.avatarCache[avatar] = await api.downloadImage(avatar)
            avatar = this.avatarCache[avatar]
          } catch (error) { avatar = '' }
        }
        const previewImages = await Promise.all(post.image_urls.slice(0, 3).map(async url => {
          try {
            this.previewCache = this.previewCache || {}
            if (!this.previewCache[url]) this.previewCache[url] = await api.downloadImage(url)
            return this.previewCache[url]
          } catch (error) { return '' }
        }))
        return { ...post, shareable, avatar: avatar || defaultAvatarFor(post.user),
          previewImages: previewImages.filter(Boolean), previewIndexes: previewImages.map((path, index) => path ? index : -1).filter(index => index >= 0), timeText: checkinTimeRange(post) }
      }))
      if (version !== this.dayVersion || this.data.selectedDate !== date) return
      this.dayCache = this.dayCache || {}
      this.dayCache[date] = ready
      this.setData({ dayPosts: ready, dayLoading: false, dayError: false })
    } catch (error) {
      if (version === this.dayVersion && this.data.selectedDate === date) {
        this.setData({ dayPosts: [], dayLoading: false, dayError: true })
      }
    }
  },
  retryDayPosts() { this.loadDayPosts(this.data.selectedDate) },
  async previewDayPhotos(event) {
    const post = this.data.dayPosts.find(item => item.id === event.currentTarget.dataset.postId)
    if (!post || !post.image_urls.length) return
    try {
      this.previewCache = this.previewCache || {}
      const urls = await Promise.all(post.image_urls.map(async url => {
        if (!this.previewCache[url]) this.previewCache[url] = await api.downloadImage(url)
        return this.previewCache[url]
      }))
      wx.previewImage({ current: urls[event.currentTarget.dataset.photoIndex || 0], urls })
    } catch (error) { api.errorToast(error) }
  },
  async load() {
    const version = this.loadVersion = (this.loadVersion || 0) + 1
    this.timeWeekRequest = null
    const { year, month, projectId, selectedDate } = this.data
    this.setData({ loading: true, loadError: false, monthError: '', timeWeekLoading: false })
    try {
      await app.ensureLogin()
      const [habits, entries] = await Promise.all([
        api.request(projectApi.statistics), api.request(`/me/checkins?month=${year}-${pad(month)}`)
      ])
      if (version !== this.loadVersion) return
      let habit = habits.find(item => item.id === projectId)
      if (!habit) {
        const project = (await getPlanProjects()).find(item => item.id === projectId)
        if (version !== this.loadVersion) return
        if (project) habit = { ...project, total_days: 0, current_streak: 0, month_days: 0, month_progress: 0, first_date: '', latest_date: '' }
      }
      if (!habit) throw new Error('待办不存在')
      habit = habitMetrics(habit)
      const currentYear = beijingDateParts().year
      const timeYear = this.data.timeYear || year || currentYear
      const timedYears = Object.keys(habit.monthly_duration_seconds || {}).map(key => Number(key.slice(0, 4)))
      const earliest = Math.min(currentYear, timeYear, ...timedYears)
      const latest = Math.max(currentYear, timeYear)
      const timeYears = Array.from({ length: latest - earliest + 1 }, (_, index) => latest - index)
      const timeYearIndex = timeYears.indexOf(timeYear)
      this.dayCache = {}
      this.setData({ habit, entries, ...calendarState(year, month, entries, projectId, selectedDate),
        timeYear, timeYears, timeYearIndex, timeMonth: this.data.timeChart ? this.data.timeMonth : month,
        timeChart: monthlyTimeChart(habit.monthly_duration_seconds, timeYear), timeWeekChart: null,
        loading: false })
      if (this.data.timeMode === 'week') this.loadTimeWeeks()
      this.loadDayPosts(selectedDate)
    } catch (error) {
      if (version === this.loadVersion) { this.setData({ loading: false, loadError: true }); api.errorToast(error) }
    }
  },
  async loadMonth(year, month, selectedDate) {
    this.calendarMonthRequest = { year, month, selectedDate }
    const version = this.monthVersion = (this.monthVersion || 0) + 1
    this.setData({ calendarLoading: true, monthError: '' })
    try {
      const entries = await api.request(`/me/checkins?month=${year}-${pad(month)}`)
      if (version !== this.monthVersion) return
      this.setData({ year, month, selectedDate, entries,
        ...calendarState(year, month, entries, this.data.projectId, selectedDate), calendarLoading: false })
      this.loadDayPosts(selectedDate)
    } catch (error) {
      if (version === this.monthVersion) { this.setData({ calendarLoading: false, monthError: '月份加载失败，请重试' }); api.errorToast(error) }
    }
  },
  shiftMonth(event) {
    if (this.data.calendarLoading) return
    const delta = Number(event.currentTarget.dataset.delta)
    const shifted = new Date(this.data.year, this.data.month - 1 + delta, 1)
    const year = shifted.getFullYear()
    if (year < 2000 || year > 2099) return
    const month = shifted.getMonth() + 1
    const now = beijingDateParts()
    const day = year === now.year && month === now.month ? now.day : 1
    this.loadMonth(year, month, `${year}-${pad(month)}-${pad(day)}`)
  },
  goToday() {
    if (this.data.calendarLoading) return
    const now = beijingDateParts()
    const year = now.year
    const month = now.month
    const selectedDate = `${year}-${pad(month)}-${pad(now.day)}`
    if (year === this.data.year && month === this.data.month) this.selectDay({ currentTarget: { dataset: { date: selectedDate } } })
    else this.loadMonth(year, month, selectedDate)
  },
  selectDay(event) {
    if (this.data.calendarLoading) return
    const selectedDate = event.currentTarget.dataset.date
    if (!selectedDate || selectedDate > beijingTodayKey()) return
    const year = Number(selectedDate.slice(0, 4))
    const month = Number(selectedDate.slice(5, 7))
    if (year !== this.data.year || month !== this.data.month) {
      this.loadMonth(year, month, selectedDate)
      return
    }
    this.setData({ selectedDate,
      ...calendarState(year, month, this.data.entries, this.data.projectId, selectedDate) })
    this.loadDayPosts(selectedDate)
  },
  goBack() { wx.navigateBack() },
})
