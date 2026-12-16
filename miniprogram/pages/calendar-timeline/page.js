// 作者：DBAA-LCT｜日程时间轴逻辑
const timelineGesture = require('./timeline-gesture')
const sheetKeyboard = require('../../utils/sheet-keyboard')
const api = require('../../api/request')
const { subscribePlanDeadlineReminders } = require('../../services/plan-reminders')
const { getPlanProjects, getPlanEvents, savePlanEvent, removePlanEvent } = require('../../api/schedule')
const { getMonthlyRecords } = require('../../api/checkins')
const { beijingTodayKey, beijingTimeText } = require('../../utils/habit-calendar')
const { validCalendarDate } = require('../../utils/planner-calendar')
const { weekdays } = require('../../models/schedule')
const { PlanItemKind, PlanTimeMode, planTimeOptions } = require('../../models/plan-item')
const { iconGroups, suggestedEmoji } = require('../../utils/project-icons')
const { tabIndexFor, syncPageTab } = require('../../utils/tab-gestures')
const {
  HOUR_HEIGHT,
  TIMELINE_GUTTER,
  EMPTY_LANE_WIDTH,
  firstDate,
  lastDate,
  timeText,
  timeMinute,
  position,
  shiftAnchor,
  calendarPeriod,
  calendarColumns
} = require('./layout')
const { colors, calendarColor } = require('./palette')
const { rangeGoalData, rangeGoalMethods } = require('./duration-goals')
const agendaNavigation = require('./agenda-navigation')
const { repeatModes } = require('./schedule-draft')
const scheduleEditor = require('./schedule-editor')

const dayLaneWidth = 750 - TIMELINE_GUTTER - EMPTY_LANE_WIDTH / 2
const tabIndex = tabIndexFor('/pages/calendar-timeline/index')

const schedulePage = {
  ...sheetKeyboard,
  ...timelineGesture,
  ...rangeGoalMethods,
  subscribePlanDeadlineReminders,
  toggleAgendaUnassigned(event) {
    const date = event.currentTarget.dataset.date
    this.setData({ [`agendaUnassignedOpen.${date}`]: !this.data.agendaUnassignedOpen[date] })
  },
  onReady() { if (this.data.view === 'agenda') syncPageTab(this, tabIndex) },
  data: {
    planTimeOptions,
    sheetKeyboardHeight: 0, sheetScrollTarget: '',
    colors, firstDate, lastDate, weekdays, repeatModes, repeatLabels: repeatModes.map(mode => mode.label),
    suggestedEmoji, iconGroups, hourHeight: HOUR_HEIGHT, gutterWidth: TIMELINE_GUTTER,
    emptyLaneWidth: EMPTY_LANE_WIDTH, gridWidth: 0, nextDate: '',
    trayOpen: false, agendaVisibleDate: '', agendaDateJumpVisible: false, agendaUnassignedOpen: {}, unassignedProjects: [],
    hours: Array.from({ length: 24 }, (_, hour) => ({ hour, label: timeText(hour * 60) })),
    columns: [], dateStrip: [], agendaDays: [], focusDay: null,
    today: '', anchor: '', rangeLabel: '', showToday: false, nowTime: '', nowTop: 0,
    scrollTarget: '', timelineScrollLeft: 0, loading: true, loadError: false, readyForEvents: false, readyForProjects: false, savingEvent: false, modalOpen: null,
    timelineDragging: false, dragPreview: null, projectDrag: null, projectTimeSavingId: '',
    historyUnlocked: false, historyPull: '', historyPullOffset: 0, agendaScrollTarget: '', subscribingPlan: false,
    pageTurnProgress: 0, pageTurnDirection: '', pageTurnDate: '',
    agendaMode: 'today', agendaModeAnimating: false, ...agendaNavigation.agendaModeStyle(0), ...rangeGoalData
  },
  onLoad(options = {}) {
    this.events = []
    const today = beijingTodayKey()
    const historyUnlocked = this.data.view === 'day' && options.history === '1'
    const date = this.data.view === 'day' && options.date
    const anchor = validCalendarDate(date) && (historyUnlocked || date >= today) ? date : today
    if (date === anchor && typeof options.focusId === 'string' && options.focusId &&
      ['event', 'scheduled', 'unassigned'].includes(options.focusKind)) {
      this.focusFromOpener = { date, id: options.focusId, kind: options.focusKind, editTime: true }
    }
    this.setData({ today, anchor, historyUnlocked, agendaVisibleDate: anchor })
  },
  onShow() {
    this.visible = true
    this.watchSheetKeyboard()
    const { anchor, view } = this.data
    if (view === 'agenda') syncPageTab(this, tabIndex)
    this.monthRequests = new Map()
    this.projectsRequest = null
    this.updateClock(false)
    this.clockTimer = setInterval(() => this.updateClock(), 15000)
    const keepList = view === 'agenda' && this.opened && this.period?.keys[0] === this.data.anchor && this.data.anchor === anchor
    const range = this.loadRange(!this.opened, keepList)
    if (view !== 'agenda') return range
    return Promise.all([range, this.loadRangeGoals()]).then(([result]) => result)
  },
  onHide() {
    this.unwatchSheetKeyboard()
    this.resetSheetKeyboard()
    this.visible = false
    this.cancelAgendaDateMeasure()
    this.cancelHistoryPull()
    this.cancelAgendaSwipe()
    this.cancelTimelineDrag()
    this.loadVersion++
    clearInterval(this.clockTimer)
  },
  onUnload() {
    this.unloaded = true
    this.unwatchSheetKeyboard()
    this.cancelAgendaDateMeasure()
    this.cancelHistoryPull()
    this.clearEdgeSwipe()
    clearTimeout(this.modeSnapTimer)
    this.timelineGesture = null
    this.loadVersion++
    clearInterval(this.clockTimer)
  },
  updateClock(refresh = true) {
    const timestamp = Date.now()
    const today = beijingTodayKey(timestamp)
    const nowTime = beijingTimeText(timestamp)
    if (nowTime === this.data.nowTime && today === this.data.today) return
    const previousToday = this.data.today
    this.setData({ today, nowTime, nowTop: position(timeMinute(nowTime)) })
    if (previousToday && previousToday !== today) {
      this.cancelHistoryPull()
      this.projectsRequest = null
      this.monthRequests = new Map()
      if (this.data.anchor === previousToday || this.data.anchor < this.earliestScheduleDate()) {
        this.setData({ anchor: today })
        if (this.data.view === 'agenda') this.resetAgendaScroll()
      }
      if (refresh && this.opened) this.loadRange()
    }
  },
  requestMonth(month) {
    const requests = this.monthRequests
    if (!requests.has(month)) {
      requests.set(month, getMonthlyRecords(month).catch(error => {
        requests.delete(month)
        throw error
      }))
    }
    return requests.get(month)
  },
  renderColumns(extra = {}) {
    const { view, today } = this.data
    const { keys, timeline, dateStrip, rangeLabel, nextDate } = this.period
    const columns = this.columns = calendarColumns(keys, today, this.entries, this.projects, this.events, this.unavailableMonths)
    if (view === 'day') columns[0].minimumWidth = Math.max(dayLaneWidth, columns[0].minimumWidth)
    // The first day keeps its row even when empty: the header block lands on its rail.
    const agendaDays = timeline ? [] : columns
      .filter((column, index) => !index || column.blocks.length || column.unassigned.length)
      .map(column => ({
        ...column,
        blocks: [...column.blocks].sort((first, second) => first.startMinute - second.startMinute)
      }))
    const focusDay = timeline ? null : columns[0]
    this.setData({ dateStrip, rangeLabel, nextDate, columns: timeline ? columns : [],
      agendaDays, focusDay,
      unassignedProjects: timeline ? columns[0].unassigned : [],
      gridWidth: TIMELINE_GUTTER + columns.reduce((width, column) => width + column.minimumWidth, nextDate ? EMPTY_LANE_WIDTH : 0),
      showToday: keys.includes(today), ...extra })
  },
  async loadRange(scrollOnLoad = false, keepList = false) {
    this.cancelHistoryPull()
    this.cancelTimelineDrag()
    const version = this.loadVersion = (this.loadVersion || 0) + 1
    const { anchor, view, today } = this.data
    this.period = calendarPeriod(anchor, today, view)
    const { keys } = this.period
    const last = keys[keys.length - 1]
    const months = [...new Set(keys.filter(key => key <= today && validCalendarDate(key)).map(key => key.slice(0, 7)))]
    const canShift = delta => {
      const target = shiftAnchor(anchor, view, delta, this.earliestScheduleDate())
      return target !== anchor && this.isScheduleDateAllowed(target)
    }
    const pending = { loading: true, loadError: false, readyForEvents: false, readyForProjects: false,
      atStart: !canShift(-1), atEnd: !canShift(1) }
    if (keepList) this.setData(pending)
    else {
      this.unavailableMonths = new Set(months)
      this.entries = []
      this.projects = []
      this.events = []
      this.renderColumns(pending)
    }
    try {
      const profile = await getApp().getProfile()
      if (version !== this.loadVersion) return
      const projects = last ? (this.projectsRequest ||= getPlanProjects({ includeExpired: true }).catch(error => {
        this.projectsRequest = null
        throw error
      })) : []
      const events = getPlanEvents(profile.id, keys[0] || anchor, last || anchor)
      const [records, [planned, personal]] = await Promise.all([
        Promise.allSettled(months.map(month => this.requestMonth(month))), Promise.allSettled([projects, events])
      ])
      if (version !== this.loadVersion) return
      this.entries = records.flatMap(result => result.status === 'fulfilled' ? result.value : [])
      this.unavailableMonths = new Set(months.filter((_, index) => records[index].status === 'rejected'))
      this.projects = planned.status === 'fulfilled' ? planned.value : []
      this.events = personal.status === 'fulfilled' ? personal.value : personal.reason?.legacyEvents || []
      this.renderColumns({ loading: false, readyForEvents: personal.status === 'fulfilled', readyForProjects: planned.status === 'fulfilled',
        loadError: [...records, planned, personal].some(result => result.status === 'rejected') })
    } catch (_) {
      if (version === this.loadVersion) this.setData({ loading: false, loadError: true, readyForEvents: false })
    } finally {
      if (version === this.loadVersion && (scrollOnLoad || !this.opened)) {
        this.opened = true
        this.scrollToRelevantHour()
      }
      if (version === this.loadVersion && this.focusFromOpener) {
        const focus = this.focusFromOpener
        this.focusFromOpener = null
        if (focus.date === this.data.anchor) this.openBlock({ currentTarget: { dataset: focus } })
      }
    }
  },
  retryLoad() { return this.loadRange() },
  ...agendaNavigation,
  scrollToRelevantHour() {
    if (this.data.view !== 'day') return
    const starts = this.data.columns.flatMap(column => column.blocks.map(block => block.startMinute))
    const minute = this.data.showToday ? timeMinute(this.data.nowTime) : starts.length ? Math.min(...starts) : 8 * 60
    this.scrollToMinute(minute)
  },
  scrollToMinute(minute) {
    const hour = Math.max(0, Math.floor(minute / 60) - 1)
    this.setData({ scrollTarget: '' }, () => this.setData({ scrollTarget: `hour-${hour}` }))
  },
  toggleUnassignedTray() {
    if (!this.timelineGesture) this.setData({ trayOpen: !this.data.trayOpen })
  },
  rememberTrayTouch(event) {
    this.timelineTouch = event.touches.length === 1 ? event.touches[0] : null
  },
  openTimeline(event) {
    if (Date.now() < (this.timelineTapUntil || 0)) return
    const { date } = event.currentTarget.dataset
    if (!this.isScheduleDateAllowed(date)) return
    const history = this.data.historyUnlocked ? '&history=1' : ''
    return wx.navigateTo({
      url: `/pages/calendar-timeline/timeline?date=${date}${history}`,
      events: { resetScheduleHistory: () => this.resetHistory() }
    })
  },
  shiftRange(event) {
    const delta = Number(event.currentTarget.dataset.delta)
    if (delta !== -1 && delta !== 1) return
    if (delta < 0 ? this.data.atStart : this.data.atEnd) return
    const { anchor, view } = this.data
    const target = shiftAnchor(anchor, view, delta, this.earliestScheduleDate())
    if (target === anchor || !this.isScheduleDateAllowed(target)) return
    this.setData({ anchor: target })
    if (view === 'agenda') this.resetAgendaScroll()
    return this.loadRange()
  },
  pickDate(event) {
    if (!this.isScheduleDateAllowed(event.detail.value)) return
    this.setData({ anchor: event.detail.value })
    if (this.data.view === 'agenda') this.resetAgendaScroll()
    return this.loadRange(true)
  },
  jumpToDate(event) {
    const { date } = event.currentTarget.dataset
    if (!this.isScheduleDateAllowed(date)) return
    this.setData({ anchor: date })
    return this.loadRange(true)
  },
  turnToDate(date) {
    if (!this.isScheduleDateAllowed(date) || this.data.loading) return
    this.atTimelineEdge = false
    this.timelineTapUntil = Date.now() + 250
    // Reflect the native scroll offset before resetting it so a repeated zero is applied.
    return new Promise(resolve => this.setData({ scrollTarget: '', timelineScrollLeft: this.nativeTimelineLeft || 0 }, () => {
      this.nativeTimelineLeft = 0
      this.setData({ anchor: date, timelineScrollLeft: 0 })
      resolve(this.loadRange(true))
    }))
  },
  goToday() {
    const { anchor, today, historyUnlocked, view } = this.data
    if (view === 'day') this.getOpenerEventChannel?.()?.emit('resetScheduleHistory')
    this.resetHistory()
    if (anchor !== today || historyUnlocked) return this.loadRange(true)
    if (view === 'day') return this.scrollToRelevantHour()
  },
  openBlock(event) {
    if (this.data.modalOpen || this.data.rangeGoalDraft || this.timelineGesture || Date.now() < (this.timelineTapUntil || 0)) return
    const { id, date, kind, editTime } = event.currentTarget.dataset
    if (kind === 'event') {
      const draft = this.events.find(item => item.id === id)
      if (draft && this.data.readyForEvents) this.setDraft({ ...draft, color: calendarColor(draft.color) })
      else if (draft) wx.showModal({ title: draft.title, content: `${draft.date} ${draft.start}–${draft.end}`, showCancel: false })
      return
    }
    const column = this.columns.find(item => item.key === date)
    const block = column?.blocks.find(item => item.id === id && item.kind === kind)
      || column?.unassigned.find(item => item.id === id && (kind === 'unassigned' || item.kind === kind))
    if (block?.itemKind !== PlanItemKind.CHECKIN) return
    if (block.expired) {
      return wx.navigateTo({ url: `/pages-history/habit-detail/habit-detail?id=${encodeURIComponent(block.id)}&date=${date}` })
    }
    if (editTime && date >= beijingTodayKey()) {
      if (this.data.projectTimeSavingId) return
      const timeMode = block.timeMode === PlanTimeMode.UNASSIGNED ? PlanTimeMode.RANGE : block.timeMode
      const start = timeMode === PlanTimeMode.ALL_DAY ? 9 * 60 : block.startMinute ?? 9 * 60
      const end = timeMode === PlanTimeMode.RANGE ? block.endMinute ?? 10 * 60 : Math.min(start + 60, 1439)
      const project = (this.projects || []).find(item => item.id === block.id)
      const schedule = project?.schedule || {}
      const repeatIndex = Math.max(0, repeatModes.findIndex(mode => mode.id === schedule.mode))
      return this.setDraft({ projectId: block.id, title: block.title, date, singleDayProject: !!project?.today_only,
        emoji: block.emoji || '📅', color: block.color || '',
        repeatIndex, originalRepeatIndex: repeatIndex,
        selectedDays: Object.fromEntries((schedule.weekdays || []).map(day => [day, true])), cycleStart: schedule.start_date || date,
        workDays: String(schedule.work_days || ''), restDays: String(schedule.rest_days || ''),
        dayDate: block.dayDate || '', timeMode,
        deadline: timeText(timeMode === PlanTimeMode.DEADLINE ? start : end), start: timeText(start), end: timeText(end) })
    }
    return this.openProjectDetails(block.id)
  },
  openProjectDetails(id) {
    return wx.navigateTo({ url: `/pages-projects/plan-schedule/index?id=${encodeURIComponent(id)}` })
  },
  newProject(event) {
    if (!this.data.readyForProjects) return
    const { date: slotDate, hour } = event.currentTarget.dataset
    if (slotDate && (this.timelineGesture || Date.now() < (this.timelineTapUntil || 0))) return
    this.openNewSchedule(slotDate || this.data.anchor, hour)
  },
  newAgendaProject() {
    if (!this.data.readyForProjects) return
    if (this.data.agendaMode === 'today') return this.openNewSchedule(this.data.today)
    this.measureAgendaDate(date => {
      if (this.visible && this.data.readyForProjects && this.data.agendaMode === 'preview') this.openNewSchedule(date)
    })
  },
  ...scheduleEditor,
  async saveEvent() {
    const draft = this.data.modalOpen
    if (!draft?.id || this.data.savingEvent) return
    const title = draft.title.trim()
    const error = !title ? '请输入日程名称' : !validCalendarDate(draft.date) ? '请选择有效日期'
      : draft.start >= draft.end ? '结束时间需晚于开始时间' : ''
    if (error) return wx.showToast({ title: error, icon: 'none' })
    const saved = await this.writeEvent(() => savePlanEvent({ ...draft, title }), draft.id)
    if (!saved || !this.visible) return
    if (!this.period.keys.includes(saved.date)) {
      this.setData({ anchor: saved.date })
      await this.loadRange()
    }
    if (this.visible && this.data.view === 'day' && this.period.keys.includes(saved.date)) {
      this.scrollToMinute(timeMinute(saved.start))
    }
  },
  removeEvent() {
    const id = this.data.modalOpen?.id
    if (!id || this.data.savingEvent) return
    wx.showModal({ title: '删除这个日程？', confirmText: '删除', confirmColor: '#A33838', success: ({ confirm }) => {
      if (confirm && this.data.modalOpen?.id === id) this.writeEvent(() => removePlanEvent(id), id)
    } })
  },
  async writeEvent(write, id) {
    if (this.data.savingEvent || !this.data.readyForEvents) return
    const version = getApp().sessionVersion
    this.setData({ savingEvent: true })
    try {
      const saved = await write()
      if (version !== getApp().sessionVersion || this.unloaded) return
      this.events = this.events.filter(item => item.id !== id)
      if (saved) this.events.push(saved)
      this.setDraft(null)
      this.renderColumns()
      return saved
    } catch (error) {
      if (version === getApp().sessionVersion && this.visible) api.errorToast(error)
    } finally {
      if (!this.unloaded) this.setData({ savingEvent: false })
    }
  }
}

module.exports = view => ({ ...schedulePage, data: { ...schedulePage.data, view } })
