// 作者：DBAA-LCT｜statistics-page逻辑
const projectApi = require('../../api/project-paths')
const { tabIndexFor, syncPageTab } = require('../../utils/tab-gestures')
const api = require('../../api/request')
const { getMonthlyRecords, getDayRecords } = require('../../api/checkins')
const { cachedDownload, readyPath, observeVisibleMedia } = require('../../storage/media-cache')
const { chronologicalPosts } = require('../../utils/moment-order')
const { historyPostActions } = require('../../services/history-posts')
const { beijingTodayKey, checkinTimeRange } = require('../../utils/habit-calendar')
const { calendarDates, readDate, validCalendarDate, calendarNavigation } = require('../../utils/planner-calendar')
const { weekdays, isPlannedOn } = require('../../models/schedule')
const { getPlanProjects } = require('../../api/schedule')
const { statisticsDefaultView, takeStatisticsEntry } = require('../../utils/statistics-preference')
const app = getApp()
const projectMarkPriority = { skipped: 1, complete: 2, timed: 3 }
const projectMarkLabels = { skipped: '跳过', complete: '已打卡', timed: '计时打卡', future: '未到', empty: '无记录' }

function cachedRequest(cache, key, fetch) {
  if (!cache[key]) {
    const request = fetch().catch(error => {
      if (cache[key] === request) delete cache[key]
      throw error
    })
    cache[key] = request
  }
  return cache[key]
}

function projectHistory(entries) {
  const history = new Map()
  for (const entry of entries) {
    if (!history.has(entry.project_id)) history.set(entry.project_id, new Map())
    const state = entry.skipped ? 'skipped' : entry.duration_seconds > 0 ? 'timed' : 'complete'
    const days = history.get(entry.project_id)
    const previous = days.get(entry.date)
    if (!previous || projectMarkPriority[state] > projectMarkPriority[previous]) days.set(entry.date, state)
  }
  return history
}

function weekRangeLabel(week) {
  const start = week[0]
  const end = week[6]
  const monthDay = date => Number(date.slice(5, 7)) + '月' + Number(date.slice(8)) + '日'
  const endLabel = start.slice(0, 7) === end.slice(0, 7) ? Number(end.slice(8)) + '日' : monthDay(end)
  return monthDay(start) + '–' + endLabel
}

function weekTitle(week) {
  // The Thursday determines the ISO week number and its year at New Year.
  const thursday = readDate(week[3])
  const year = thursday.getUTCFullYear()
  const number = Math.ceil(((thursday - Date.UTC(year, 0, 1)) / 86400000 + 1) / 7)
  return year + '年第' + number + '周'
}

function weekHabitSummary(records, week, today) {
  const weekMarks = week.map((date, index) => ({
    date, weekday: weekdays[index].slice(1), isToday: date === today,
    state: date > today ? 'future' : records?.get(date) || 'empty'
  }))
  const weekCompletedDays = weekMarks.filter(mark => mark.state === 'complete' || mark.state === 'timed').length
  const weekSummary = weekMarks.map(mark => '周' + mark.weekday + projectMarkLabels[mark.state]).join('，')
  return { weekMarks, weekCompletedDays, weekSummary }
}

function monthCompletedDays(records, month) {
  let completed = 0
  for (const [date, state] of records || []) {
    if (date.startsWith(month) && state !== 'skipped') completed++
  }
  return completed
}

function calendarCells(calendar, entries, selectedMonth, today, projects = []) {
  const recordsByDay = new Map()
  for (const entry of entries) {
    if (!recordsByDay.has(entry.date)) recordsByDay.set(entry.date, new Map())
    const records = recordsByDay.get(entry.date)
    // A successful check-in takes precedence if the same item also has a skip.
    if (records.get(entry.project_id) !== false) records.set(entry.project_id, !!entry.skipped)
  }

  const monthDays = calendar.monthDays.map((key, index) => {
    const records = recordsByDay.get(key)
    let checkinCount = 0
    let skippedCount = 0
    for (const skipped of records?.values() || []) {
      if (skipped) skippedCount++
      else checkinCount++
    }

    let plannedCount = 0
    let plannedCheckins = 0
    let plannedSkips = 0
    if (key <= today) {
      const date = readDate(key)
      for (const project of projects) {
        if (!isPlannedOn(project, key, date, today)) continue
        // A check-in made before delisting on this day still counts.
        if (!records?.has(project.id) && project.delisted_periods?.some(({ start, end }) =>
          key >= start && (!end || key < end))) continue
        plannedCount++
        const skipped = records?.get(project.id)
        if (skipped === false) plannedCheckins++
        if (skipped === true) plannedSkips++
      }
    }

    return { key, day: Number(key.slice(8)), label: weekdays[index % 7], checkinCount, skippedCount,
      plannedCount, plannedCheckins, plannedSkips,
      checkinPercent: plannedCount ? plannedCheckins / plannedCount * 100 : 0,
      progressPercent: plannedCount ? (plannedCheckins + plannedSkips) / plannedCount * 100 : 0,
      muted: key > today || key.slice(0, 7) !== selectedMonth }
  })
  const weekStart = monthDays.findIndex(day => day.key === calendar.week[0])
  return { week: monthDays.slice(weekStart, weekStart + 7), monthDays }
}

function statsDaySummary(history, habits, today) {
  return (date, index) => {
    const counts = { complete: 0, timed: 0, skipped: 0 }
    const projects = []
    const skippedProjects = []
    habits.forEach((habit, projectIndex) => {
      const state = history.get(habit.id)?.get(date)
      if (!state) return
      counts[state]++
      const project = { id: habit.id, title: habit.title, tone: projectIndex % 4, state }
      if (state === 'skipped') skippedProjects.push(project)
      else projects.push(project)
    })
    return { date, day: Number(date.slice(8)), weekday: weekdays[index % 7], isToday: date === today,
      future: date > today, ...counts, projects, skippedProjects }
  }
}

function orderStatsHabits(habits, period) {
  const key = period + 'CompletedDays'
  return [...habits].sort((first, second) => (second[key] || 0) - (first[key] || 0))
}

const { shareToday } = require('../../utils/share-today')

const statisticsPage = {
  onShareAppMessage: shareToday,
  onReady() { syncPageTab(this, this.tabIndex) },
  ...historyPostActions,
  ...calendarNavigation,
  data: {
    weekdays, week: [], monthDays: [], monthLabel: '', selectedMonth: '', calendarExpanded: false,
    statsMode: 'date', today: '', selectedDate: '', dateLabel: '', dayCount: 0, loading: true, loadError: false,
    dayPosts: [], dayLoading: false, dayError: false, deletingPostId: '', noteEditor: null,
    habits: [], statsLoading: true, statsError: false, statsPeriod: 'week', statsWeekLabel: '', statsDays: [], statsMonthLabel: '', statsMonthDays: [],
    statsYearLabel: '', statsYearMonths: [], statsYearLoading: false, statsYearError: false,
    statsWeekTitle: '', statsWindowAnchor: '', statsCanNext: false, statsWindowLoading: false, statsWindowError: false
  },
  closeMomentMenus() {
    const posts = this.selectAllComponents ? this.selectAllComponents('.timeline-post') : []
    posts.forEach(post => post.closeMenu())
  },
  onMomentMenuOpen(event) {
    const posts = this.selectAllComponents ? this.selectAllComponents('.timeline-post') : []
    const { id, version } = event.detail
    const active = posts.find(post => post.data.post.id === id)
    posts.forEach(post => { if (post !== active) post.closeMenu() })
    const tabBar = this.getTabBar && this.getTabBar()
    if (active && tabBar) tabBar.measureBounds(bounds => {
      if (bounds) active.fitMenuAbove(bounds.top, version)
    })
  },
  onMomentPreview(event) { this.previewDayPhotos({ currentTarget: { dataset: { postId: event.detail.id, photoIndex: event.detail.index } } }) },
  onShow() {
    this.visible = true
    this.showStatisticsEntry(this.projectOnly ? 'project' : takeStatisticsEntry() || this.statisticsEntry || 'combined')
  },
  openStatisticsEntry(entry) {
    if (entry !== this.statisticsEntry) this.showStatisticsEntry(entry)
  },
  showStatisticsEntry(entry) {
    this.statisticsEntry = entry
    const fixedStatsMode = entry === 'combined' ? '' : entry
    if (!this.projectOnly) wx.setNavigationBarTitle?.({ title: fixedStatsMode ? '日期统计' : '统计' })
    this.setData({ fixedStatsMode, statsMode: fixedStatsMode || statisticsDefaultView(),
      loading: true, loadError: false, statsLoading: true, statsError: false }, () => this.afterPaint(() => {
      if (this.visible) this.refreshStatistics()
    }))
    syncPageTab(this, this.tabIndex)
  },
  async loadStats() {
    const version = this.statsVersion = (this.statsVersion || 0) + 1
    this.setData({ statsLoading: true, statsError: false })
    try {
      await app.ensureLogin()
      if (version !== this.statsVersion) return
      const cache = this.calendarSession()
      const today = cache.today
      const { week, monthDays, monthLabel } = calendarDates(today)
      const months = [...new Set([week[0].slice(0, 7), today.slice(0, 7)])]
      const [habits, monthEntries] = await Promise.all([
        api.request(projectApi.statistics),
        Promise.all(months.map(month => this.requestMonth(month)))
      ])
      if (version !== this.statsVersion) return
      if (cache !== this.calendarSession()) return this.loadStats()
      const month = today.slice(0, 7)
      const history = projectHistory(monthEntries.flat().filter(entry => entry.date <= today))
      const ready = habits.filter(habit => habit.total_days > 0).map(habit => {
        const records = history.get(habit.id)
        return { ...habit, ...weekHabitSummary(records, week, today),
          monthCompletedDays: monthCompletedDays(records, month) }
      })
      ready.sort((first, second) => second.weekCompletedDays - first.weekCompletedDays)
      const summarizeDay = statsDaySummary(history, ready, today)
      const statsDays = week.map(summarizeDay)
      const statsMonthDays = monthDays.map((date, index) => date.startsWith(month)
        ? summarizeDay(date, index) : { date, outside: true })
      this.statsSource = { cache, version, today, habits: ready, records: new Map(months.map((key, index) => [key, monthEntries[index]])) }
      this.setData({ habits: orderStatsHabits(ready, this.data.statsPeriod), statsDays, statsMonthDays,
        statsWeekLabel: weekRangeLabel(week), statsWeekTitle: weekTitle(week), statsMonthLabel: monthLabel, statsLoading: false,
        statsYearLabel: today.slice(0, 4) + '年', statsYearMonths: [], statsYearLoading: false, statsYearError: false,
        statsWindowAnchor: '', statsCanNext: false, statsWindowLoading: false, statsWindowError: false })
      if (this.data.statsPeriod === 'year') await this.loadYearStats()
    } catch (error) {
      if (version === this.statsVersion) this.setData({ statsLoading: false, statsError: true })
    }
  },
  calendarSession() {
    const account = getApp()
    const session = account.sessionVersion
    const token = account.globalData?.token
    const today = beijingTodayKey()
    const cached = this.calendarCache
    if (!cached || cached.session !== session || cached.token !== token || cached.today !== today) {
      this.dayCache = Object.create(null)
      this.calendarCache = { session, token, today, requests: Object.create(null),
        thumbnails: new Map(), originals: new Map(), days: this.dayCache }
      this.entries = []
    }
    return this.calendarCache
  },
  requestMonth(month) {
    return cachedRequest(this.calendarSession().requests, month, () => getMonthlyRecords(month))
  },
  async loadYearStats() {
    const source = this.statsSource
    if (!source || source.cache !== this.calendarSession() || source.version !== this.statsVersion || source.yearHistory || this.yearLoadingSource === source) return
    this.yearLoadingSource = source
    this.setData({ statsYearLoading: true, statsYearError: false })
    const year = source.today.slice(0, 4)
    const currentMonth = source.today.slice(0, 7)
    const months = Array.from({ length: 12 }, (_, index) => year + '-' + String(index + 1).padStart(2, '0'))
    const missing = months.filter(month => month <= currentMonth && !source.records.has(month))
    try {
      // Bound parallel requests so the first annual load doesn't fill the client's network queue.
      for (let index = 0; index < missing.length; index += 4) {
        await Promise.all(missing.slice(index, index + 4).map(async month => {
          source.records.set(month, await this.requestMonth(month))
        }))
        if (source.version !== this.statsVersion || source.cache !== this.calendarSession()) return
      }
      const history = projectHistory(months.flatMap(month => source.records.get(month) || [])
        .filter(entry => entry.date <= source.today))
      const activity = new Map()
      const habits = source.habits.map(habit => {
        let yearCompletedDays = 0
        for (const [date, state] of history.get(habit.id) || []) {
          if (state === 'skipped') continue
          activity.set(date, (activity.get(date) || 0) + 1)
          yearCompletedDays++
        }
        return { ...habit, yearCompletedDays }
      })
      const statsYearMonths = months.map((month, index) => ({
        month, label: (index + 1) + '月', future: month > currentMonth, current: month === currentMonth,
        days: calendarDates(month + '-01').monthDays.map(date => {
          if (!date.startsWith(month)) return { date, outside: true }
          return { date, future: date > source.today, completed: activity.get(date) || 0 }
        })
      }))
      source.yearHistory = history
      source.habits = habits
      this.setData({ statsYearMonths, statsYearLoading: false,
        ...(this.data.statsPeriod === 'year' ? { habits: orderStatsHabits(habits, 'year') } : {}) })
    } catch (_) {
      if (source.version === this.statsVersion) this.setData({ statsYearLoading: false, statsYearError: true })
    } finally {
      if (this.yearLoadingSource === source) this.yearLoadingSource = null
    }
  },
  selectStatsPeriod(event) {
    const { period } = event.detail
    if (!['week', 'month', 'year'].includes(period) || period === this.data.statsPeriod) return
    if (period !== 'year' && this.statsSource) return this.loadStatsWindow(period, this.statsSource.today)
    this.statsWindowVersion = (this.statsWindowVersion || 0) + 1
    this.setData({ statsPeriod: period, habits: orderStatsHabits(this.statsSource?.habits || this.data.habits, period),
      statsWindowAnchor: '', statsCanNext: false, statsWindowLoading: false, statsWindowError: false })
    if (period === 'year') return this.loadYearStats()
  },
  selectStatsYearMonth(event) {
    const { month } = event.detail
    const group = this.data.statsYearMonths.find(item => item.month === month)
    if (group && !group.future) return this.loadStatsWindow('month', month + '-01')
  },
  shiftStatsWindow(event) {
    const delta = Number(event.detail.delta)
    const { statsPeriod: period, statsWindowAnchor, statsCanNext } = this.data
    const today = this.statsSource?.today
    if (!today || (delta !== -1 && delta !== 1) || (delta === 1 && !statsCanNext)
        || (period !== 'week' && period !== 'month')) return
    const date = readDate(statsWindowAnchor || today)
    if (period === 'week') date.setUTCDate(date.getUTCDate() + delta * 7)
    else {
      date.setUTCDate(1)
      date.setUTCMonth(date.getUTCMonth() + delta)
    }
    return this.loadStatsWindow(period, date.toISOString().slice(0, 10))
  },
  resetStatsWindow() {
    if (!this.data.statsCanNext || !this.statsSource) return
    return this.loadStatsWindow(this.data.statsPeriod, this.statsSource.today)
  },
  retryStatsWindow() {
    return this.loadStatsWindow(this.data.statsPeriod, this.data.statsWindowAnchor)
  },
  async loadStatsWindow(period, anchor) {
    const source = this.statsSource
    if (!source || source.cache !== this.calendarSession() || source.version !== this.statsVersion || !validCalendarDate(anchor) || anchor > source.today
        || (period !== 'week' && period !== 'month')) return
    const version = this.statsWindowVersion = (this.statsWindowVersion || 0) + 1
    const { today } = source
    const { week, monthDays, monthLabel } = calendarDates(anchor)
    const month = anchor.slice(0, 7)
    const monthly = period === 'month'
    const months = monthly ? [month] : [...new Set(week.filter(date => date <= today).map(date => date.slice(0, 7)))]
    const statsCanNext = monthly ? month < today.slice(0, 7) : week[6] < today
    const labels = monthly ? { statsMonthLabel: monthLabel }
      : { statsWeekLabel: weekRangeLabel(week), statsWeekTitle: weekTitle(week) }
    const controls = { statsPeriod: period, statsWindowAnchor: anchor, statsCanNext, statsWindowError: false, ...labels }
    const missing = months.filter(key => !source.records.has(key))
    try {
      if (missing.length) {
        this.setData({ ...controls, statsWindowLoading: true })
        await Promise.all(missing.map(async key => source.records.set(key, await this.requestMonth(key))))
      }
      if (version !== this.statsWindowVersion || source.version !== this.statsVersion || source.cache !== this.calendarSession()) return
      const history = projectHistory(months.flatMap(key => source.records.get(key)).filter(entry => entry.date <= today))
      const summarizeDay = statsDaySummary(history, source.habits, today)
      const habits = source.habits.map(habit => {
        const records = history.get(habit.id)
        return monthly ? { ...habit, monthCompletedDays: monthCompletedDays(records, month) }
          : { ...habit, ...weekHabitSummary(records, week, today) }
      })
      const chart = monthly ? { statsMonthDays: monthDays.map((date, index) => date.startsWith(month)
        ? summarizeDay(date, index) : { date, outside: true }) } : { statsDays: week.map(summarizeDay) }
      this.setData({ ...controls, ...chart, habits: orderStatsHabits(habits, period), statsWindowLoading: false })
    } catch (_) {
      if (version === this.statsWindowVersion && source.version === this.statsVersion) {
        this.setData({ statsWindowLoading: false, statsWindowError: true })
      }
    }
  },
  selectStatsMode(event) {
    if (this.data.fixedStatsMode) return
    const { mode } = event.currentTarget.dataset
    if ((mode === 'date' || mode === 'project') && mode !== this.data.statsMode) {
      this.setData({ statsMode: mode }, () => this.observeDayPhotos())
      syncPageTab(this, this.tabIndex)
    }
  },
  selectDay(event) { return this.selectDate(event.currentTarget.dataset.date) },
  selectDate(date) {
    if (validCalendarDate(date) && date !== this.data.selectedDate) return this.load(date)
  },
  toggleCalendar() {
    if (!this.data.selectedDate) return
    this.setData({ calendarExpanded: !this.data.calendarExpanded })
    return this.refreshDate()
  },
  refreshDate() {
    const { selectedDate, today } = this.data
    return this.load(selectedDate === today ? undefined : selectedDate)
  },
  goToday() { return this.load() },
  openHabit(event) {
    const { id } = event.currentTarget.dataset
    if (!this.data.habits.some(habit => habit.id === id)) return
    wx.navigateTo({ url: `/pages-history/habit-detail/habit-detail?id=${encodeURIComponent(id)}` })
  },
  afterPaint(callback) {
    if (typeof wx !== 'undefined' && typeof wx.nextTick === 'function') wx.nextTick(callback)
    else setTimeout(callback, 0)
  },
  onPageScroll() { this.closeMomentMenus() },
  onPullDownRefresh() {
    this.calendarCache = null
    return this.refreshStatistics().finally(() => wx.stopPullDownRefresh())
  },
  refreshStatistics() {
    const mode = this.data.fixedStatsMode
    if (mode === 'date') return this.refreshDate()
    if (mode === 'project') return this.loadStats()
    return Promise.all([this.refreshDate(), this.loadStats()])
  },
  onHide() {
    this.invalidateStatistics()
    this.setData({ dayLoading: false })
  },
  onUnload() {
    this.invalidateStatistics()
  },
  invalidateStatistics() {
    this.stopPhotoObserver()
    this.statsSource = null
    this.calendarCache = null
    this.entries = []
    this.dayCache = null
    this.visible = false
    this.loadVersion = (this.loadVersion || 0) + 1
    this.dayVersion = (this.dayVersion || 0) + 1
    this.statsVersion = (this.statsVersion || 0) + 1
  },
  async loadDayPosts(date) {
    const version = this.dayVersion = (this.dayVersion || 0) + 1
    const cache = this.calendarSession()
    const current = () => version === this.dayVersion && this.data.selectedDate === date && cache === this.calendarSession()
    this.stopPhotoObserver()
    this.setData({ dayPosts: [], dayLoading: true, dayError: false })
    try {
      const records = this.entries.filter(entry => entry.date === date)
      const feed = records.length ? await cachedRequest(cache.days, date,
        () => getDayRecords(date)) : []
      if (version !== this.dayVersion || this.data.selectedDate !== date) return
      if (cache !== this.calendarSession()) return this.load(date)
      const postsById = new Map(feed.filter(post => !post.post_deleted).map(post => [post.id, post]))
      const ready = chronologicalPosts(records.map(record => {
        const ownPost = postsById.get(record.id)
        const shareable = date === this.data.today && !!(record.shareable || (ownPost && record.can_share_checkins))
        const post = ownPost ? { ...record, ...ownPost, shareable } : { ...record, shareable, recordOnly: true, image_urls: [] }
        return { ...post, thumbnailPaths: post.image_urls.map(url => readyPath(cache.thumbnails, url)), timeText: checkinTimeRange(post) }
      }))
      this.setData({ dayPosts: ready, dayLoading: false, dayError: false }, () => {
        if (current()) this.observeDayPhotos()
      })
    } catch (error) {
      if (current()) this.setData({ dayPosts: [], dayLoading: false, dayError: true })
    }
  },
  stopPhotoObserver() {
    this.photoObserver?.disconnect()
    this.photoObserver = null
  },
  observeDayPhotos() {
    this.stopPhotoObserver()
    if (this.data.statsMode !== 'date' || !this.data.dayPosts.some(post => post.image_urls.length)) return
    const version = this.dayVersion
    this.photoObserver = observeVisibleMedia(this, '.timeline-photo-entry', this.data.dayPosts.length, index => {
      if (version !== this.dayVersion) return
      const post = this.data.dayPosts[index]
      if (post?.image_urls.length && !post.thumbnailPaths.every(Boolean)) this.loadPostThumbnails(index, post, version)
    })
  },
  async loadPostThumbnails(index, post, version) {
    const cache = this.calendarSession()
    const paths = await Promise.all(post.image_urls.map(url =>
      cachedDownload(cache.thumbnails, url, api.downloadThumbnail).catch(() => '')))
    if (version === this.dayVersion && cache === this.calendarSession() && this.data.dayPosts[index]?.id === post.id) {
      this.setData({ [`dayPosts[${index}].thumbnailPaths`]: paths })
    }
  },
  retryDayPosts() { return this.loadDayPosts(this.data.selectedDate) },
  async previewDayPhotos(event) {
    const post = this.data.dayPosts.find(item => item.id === event.currentTarget.dataset.postId)
    if (!post?.image_urls.length) return
    const version = this.dayVersion
    const cache = this.calendarSession()
    try {
      const urls = await Promise.all(post.image_urls.map(url =>
        cachedDownload(cache.originals, url, api.downloadImage)))
      if (version === this.dayVersion && cache === this.calendarSession()) {
        wx.previewImage({ current: urls[event.currentTarget.dataset.photoIndex || 0], urls })
      }
    } catch (error) {
      if (version === this.dayVersion && cache === this.calendarSession()) api.errorToast(error)
    }
  },
  async load(date) {
    const version = this.loadVersion = (this.loadVersion || 0) + 1
    const today = beijingTodayKey()
    const selectedDate = date || today
    const month = selectedDate.slice(0, 7)
    const calendar = calendarDates(selectedDate)
    const visibleDays = this.data.calendarExpanded ? calendar.monthDays : calendar.week
    const months = [...new Set(visibleDays.filter(key => key <= today && validCalendarDate(key)).map(key => key.slice(0, 7)))]
    const dateLabel = `${Number(selectedDate.slice(5, 7))}月${Number(selectedDate.slice(8))}日`
    this.dayVersion = (this.dayVersion || 0) + 1
    this.stopPhotoObserver()
    this.setData({
      selectedDate, today, dayCount: 0, selectedMonth: month, monthLabel: calendar.monthLabel,
      ...calendarCells(calendar, [], month, today),
      dateLabel,
      loading: true,
      loadError: false,
      planError: false,
      dayPosts: [],
      dayLoading: false,
      dayError: false
    })
    try {
      await app.ensureLogin()
      if (version !== this.loadVersion) return
      const cache = this.calendarSession()
      const [records, projects] = await Promise.all([
        Promise.all(months.map(key => this.requestMonth(key))),
        months.length ? cachedRequest(cache.requests, 'projects', () => getPlanProjects({ includeMissed: true })).catch(() => null) : []
      ])
      if (version !== this.loadVersion) return
      if (cache !== this.calendarSession()) return this.load(date)
      const entries = this.entries = records.flat()
      const planError = !Array.isArray(projects)
      const dayCount = entries.filter(entry => entry.date === selectedDate && !entry.skipped).length
      this.setData({ dayCount, loading: false, planError,
        ...calendarCells(calendar, entries, month, today, planError ? [] : projects) })
      await this.loadDayPosts(selectedDate)
    } catch (error) {
      if (version === this.loadVersion) { this.setData({ loading: false, loadError: true }); api.errorToast(error) }
    }
  },
}

function createStatisticsPage(path, projectOnly = false) {
  const mode = projectOnly ? 'project' : ''
  return { ...statisticsPage, tabIndex: tabIndexFor(path), projectOnly,
    data: { ...statisticsPage.data, fixedStatsMode: mode, statsMode: mode || 'date' } }
}

module.exports = { createStatisticsPage }
