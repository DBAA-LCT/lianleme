// 作者：DBAA-LCT｜新手引导演示逻辑
const { guideCard, guidePosts, checkinId } = require('../../utils/checkin-guide')
const { beijingTodayKey, beijingTimeText, pad } = require('../../utils/habit-calendar')
const { elapsedSeconds, clockText } = require('../../utils/checkin-timer')
const { TAB_ITEMS } = require('../../utils/tab-layout')
const { projectIconBackground, completedProjectIcon, projectCompletionMotion } = require('../../utils/project-icons')
const features = require('./features')
const { socialEnabled } = require('../../utils/social-mode')
const { statisticsViews } = require('../../utils/statistics-preference')

const demoUser = { id: 'getting-started-demo', nickname: '你 · 示例' }
const sampleNote = guidePosts({}, demoUser)[0]
const samplePhoto = '/assets/illustrations/christmas/apple.png'
const demoProject = { id: 'guide-workout', title: '你练了么', emoji: '✓', note: '今天完成了一次练习。', visibility: 'public' }
const starterMode = 'normal'
const checkinPrompts = { normal: '点击完成打卡', timer: '点击开始计时打卡', skip: '滑动跳过打卡' }
const startingManagerProjects = [{ ...demoProject, schedule: { mode: 'daily' } }]
const managerSampleUid = 'A1B2C3D4E5F6'

function demoManagerSections(projects) {
  const entries = projects.map(item => ({
    ...item, scheduleLabel: scheduleLabel(item.schedule),
    timeLabel: planTimeLabel(planTimingOn(item, beijingTodayKey()))
  }))
  return [
    { id: 'scheduled', title: '已安排', empty: '没有已安排的待办。', projects: entries.filter(item => item.schedule.mode !== 'none') },
    { id: 'unscheduled', title: '未安排', empty: '没有待安排的待办。', projects: entries.filter(item => item.schedule.mode === 'none') }
  ]
}

const sampleDate = beijingTodayKey()
const { calendarDates } = require('../../utils/planner-calendar')
const { weekdays, scheduleLabel, planTimingOn } = require('../../models/schedule')
const { durationGoalProgress } = require('../../utils/duration-goal')
const { planTimeLabel } = require('../../models/plan-item')
const sampleWeek = calendarDates(sampleDate).week
const defaultLesson = features.findIndex(feature => feature.id === 'checkin')
const sampleDays = ['一', '二', '三', '四', '五', '六', '日'].map((weekday, index) => {
  const date = sampleWeek[index]
  const skipped = index === 2 && date < sampleDate
  const timed = !skipped && index % 2 === 1
  return {
    date, day: Number(date.slice(8)), weekday, isToday: date === sampleDate,
    ...(date > sampleDate ? { projects: [], skippedProjects: [], complete: 0, timed: 0, skipped: 0 } : {
      projects: skipped ? [] : [demoProject], skippedProjects: skipped ? [demoProject] : [],
      complete: skipped || timed ? 0 : 1, timed: timed ? 1 : 0, skipped: skipped ? 1 : 0
    })
  }
})

function demoCards(record = null, reminders = {}, reminderTime = '20:00', noteActionLabel = '补写随笔') {
  return [{
    ...guideCard({ record }, demoUser),
    ...demoProject,
    isDemo: true, favorite: true, reminderTime, reminderChecked: !!reminders[demoProject.id],
    noteActionLabel, skipLabel: '没练', starter_mode: starterMode
  }]
}

function demoQueue(record) {
  const checkinState = record ? (record.skipped ? 'skipped' : 'checkedIn') : 'pending'
  return [{
    ...demoProject, iconBackground: projectIconBackground(demoProject.emoji), checkinState,
    completionMotion: projectCompletionMotion(demoProject.emoji), completedIllustration: completedProjectIcon(demoProject.emoji),
    checkinTimeText: record && !record.skipped ? beijingTimeText(record.created_at) : '',
    checkinStatusLabel: checkinState === 'pending' ? '待打卡' : checkinState === 'skipped' ? '已跳过' : '已打卡'
  }]
}

function demoDateStrip(date) {
  const anchor = new Date(date + 'T00:00:00Z')
  const monday = anchor.getTime() - ((anchor.getUTCDay() + 6) % 7) * 86400000
  return ['一', '二', '三', '四', '五', '六', '日'].map((weekday, index) => {
    const key = new Date(monday + index * 86400000).toISOString().slice(0, 10)
    return { key, weekday, day: Number(key.slice(8)), label: key, selected: key === date, isToday: key === sampleDate }
  })
}

function demoStatsDate(selectedDate) {
  const calendar = calendarDates(selectedDate)
  const dayInfo = (key, index) => {
    const day = sampleDays.find(item => item.date === key)
    const checked = day && (day.complete || day.timed) ? 1 : 0
    return { key, label: weekdays[index % 7], day: Number(key.slice(8)),
      muted: key.slice(0, 7) !== selectedDate.slice(0, 7),
      plannedCount: 1, plannedCheckins: checked, plannedSkips: day?.skipped || 0,
      checkinPercent: checked * 100, progressPercent: checked || day?.skipped ? 100 : 0 }
  }
  const dateLabel = Number(selectedDate.slice(5, 7)) + '月' + Number(selectedDate.slice(8)) + '日'
  return { selectedDate, dateLabel, today: sampleDate, weekdays, monthLabel: calendar.monthLabel,
    week: calendar.week.map(dayInfo), monthDays: calendar.monthDays.map(dayInfo),
    dayCount: dayInfo(selectedDate, 0).plannedCheckins }
}

function demoScheduleTime(time, end = '18:30') {
  const minutes = value => Number(value.slice(0, 2)) * 60 + Number(value.slice(3))
  const firstMinute = minutes(time)
  return {
    scheduleTime: time, scheduleEnd: end,
    scheduleAnchor: 'hour-' + Math.max(0, Math.floor(firstMinute / 60) - 2),
    eventTop: firstMinute * 2, eventHeight: Math.max(64, (minutes(end) - firstMinute) * 2)
  }
}

function initialExercise(record = null) {
  return {
    managerProjects: startingManagerProjects, managerSections: demoManagerSections(startingManagerProjects),
    managerQuery: '', noMatches: false, managerSearchReady: false, joinedProject: null, pendingProject: null,
    guideStep: 1, lessonComplete: false, guideSettings: true, reduceMotion: false, autoOpenNote: true, nickname: '示例用户',
    statisticsViews, statisticsViewIndex: 0, calendarExpanded: false, weekCount: sampleDays.filter(day => day.complete || day.timed).length,
    demoCards: record ? demoCards(record, {}, '20:00', '补写随笔') : demoCards(),
    demoProjectId: demoProject.id, demoRecord: record,
    checkinMode: starterMode, checkinPrompts, subscriptionCount: 0,
    demoProjects: demoQueue(record), reminders: {},
    timing: false, queueTimer: null, timerText: '00:00:00',
    sampleNote: { ...sampleNote, project_title: demoProject.title, emoji: demoProject.emoji, color: '#D8CDE4', content: demoProject.note },
    timelineHours: Array.from({ length: 24 }, (_, hour) => pad(hour)),
    sampleDays, scheduleDate: sampleDate, dateStrip: demoDateStrip(sampleDate),
    ...demoScheduleTime('18:00'), scheduleDraft: null, ...demoStatsDate(sampleDate),
    reminderTime: '20:00', reminderOpen: false, goalProgress: durationGoalProgress(30, [], sampleDate), checklistShare: null,
    sampleNoteDraft: '', samplePhotos: [], samplePrivate: false, savedDemoNote: null,
    scheduleOpen: false, scheduleTimes: {}, statsMode: 'date'
  }
}

Page({
  data: {
    ...initialExercise(),
    deviceViewport: null, exerciseRevision: 0,
    navTop: 0, navHeight: 44, navInset: 92,
    featureTitles: features.map(feature => feature.title),
    screenTabs: TAB_ITEMS, lesson: features[defaultLesson], lessonIndex: defaultLesson,
    socialEnabled: socialEnabled()
  },
  onLoad(query = {}) {
    const index = features.findIndex(feature => feature.id === query.feature)
    this.fitNavigation()
    this.setLessonState(index < 0 ? defaultLesson : index)
  },
  fitNavigation() {
    const { statusBarHeight = 0, windowWidth = 0 } = wx.getWindowInfo?.() || wx.getSystemInfoSync?.() || {}
    const capsule = wx.getMenuButtonBoundingClientRect?.()
    const hasCapsule = capsule?.height > 0
    const gap = hasCapsule ? Math.max(0, capsule.top - statusBarHeight) : 0
    this.setData({
      navTop: statusBarHeight,
      navHeight: hasCapsule ? capsule.height + 2 * gap : 44,
      navInset: hasCapsule ? Math.max(48, windowWidth - capsule.left + 4) : 92
    })
  },
  goBack() {
    wx.navigateBack({
      fail: () => wx.redirectTo({ url: '/pages-account/getting-started/index' })
    })
  },
  onReady() { this.fitDeviceViewport() },
  onResize() {
    this.fitNavigation()
    this.fitDeviceViewport()
  },
  fitDeviceViewport() {
    const { windowWidth } = wx.getWindowInfo?.() || wx.getSystemInfoSync?.() || {}
    if (!(windowWidth > 0)) return
    this.createSelectorQuery().select('.guide-device-viewport').boundingClientRect(rect => {
      if (!(rect?.width > 0 && rect.height > 0) || this.unloaded) return
      const scale = rect.width / windowWidth
      this.setData({ deviceViewport: { width: windowWidth, height: rect.height / scale, scale } })
    }).exec()
  },
  selectPracticeTab(event) {
    const id = event.detail.id
    const target = { today: 'checkin', agenda: 'schedule', profile: 'projects',
      statistics: 'statistics', projectStatistics: 'statistics' }[id]
    if (!target) return
    this.showLesson(features.findIndex(item => item.id === target))
    if (target === 'statistics') this.setGuideStep(id === 'projectStatistics' ? 2 : 3)
  },
  openProjects() { this.showLesson(features.findIndex(item => item.id === 'projects')); this.setGuideStep(2) },
  openSettings() { this.showLesson(features.findIndex(item => item.id === 'settings')); this.setGuideStep(2) },
  openCreateProject() { this.openProjects(); this.openCreate() },
  changeStatisticsView(event) {
    const index = Number(event.detail.value)
    if (statisticsViews[index]) this.setData({ statisticsViewIndex: index, lessonComplete: true })
  },
  changeAutoOpenNote(event) { this.setData({ autoOpenNote: event.detail.value, lessonComplete: true }) },
  showLesson(index) {
    const lesson = features[index]
    if (!lesson || index === this.data.lessonIndex) return
    this.setLessonState(index)
    wx.pageScrollTo({ scrollTop: 0, duration: 0 })
  },
  setLessonState(index) {
    this.cancelDemoTimer()
    const lesson = features[index]
    const record = lesson.id === 'notes' ? {
      id: checkinId, created_at: new Date().toISOString(), local_date: beijingTodayKey(),
      skipped: false, content: '', image_urls: [], werun_steps: 6428
    } : null
    const exercise = initialExercise(record)
    if (lesson.id === 'goals') exercise.demoCards[0].starter_mode = 'timer'
    if (lesson.id === 'steps') {
      exercise.demoCards[0].can_manage_invite = true
      exercise.demoCards[0].werun_enabled = false
    }
    this.setData({
      ...exercise, lesson, lessonIndex: index,
      exerciseRevision: this.data.exerciseRevision + 1
    })
  },
  restartLesson() {
    this.setLessonState(this.data.lessonIndex)
    wx.pageScrollTo({ scrollTop: 0, duration: 0 })
  },
  openNextLesson() {
    if (this.data.lessonComplete) this.showLesson(this.data.lessonIndex + 1)
  },
  pickLesson(event) { this.showLesson(Number(event.detail.value)) },
  nextGuideStep() { this.setGuideStep(this.data.guideStep + 1) },
  previousGuideStep() { this.setGuideStep(this.data.guideStep - 1) },
  setGuideStep(step, lesson = this.data.lesson, lessonIndex = this.data.lessonIndex, checkinMode = this.data.checkinMode) {
    if (step < 1 || step > lesson.steps.length) return
    this.cancelDemoTimer()
    const changes = {
      lesson, lessonIndex, guideStep: step, checkinMode, reminderOpen: lesson.id === 'reminders' && step === 2,
      scheduleOpen: lesson.id === 'schedule' && step === 3, scheduleDraft: { start: this.data.scheduleTime, end: this.data.scheduleEnd },
      statsMode: lesson.id === 'statistics' && step === 2 ? 'project' : 'date',
      checklistShare: null
    }

    if (this.data.demoRecord && (lesson.id === 'reminders' || (lesson.id === 'checkin' && step === 1))) {
      this.updateDemoCard(null, { ...changes, checkinMode: starterMode, lessonComplete: false })
    } else {
      if (lesson.section !== this.data.lesson.section) changes.checkinMode = starterMode
      this.setData(changes)
    }
    if (lesson.id === 'sharing' && step === 2) this.setChecklistSelection([])
  },
  startLessonSwipe(event) {
    if (event.mark?.demo || event.touches.length !== 1) {
      this.lessonTouch = null
      return
    }
    this.lessonTouch = event.touches[0]
  },
  finishLessonSwipe(event) {
    const start = this.lessonTouch
    this.lessonTouch = null
    const end = event.changedTouches[0]
    if (!start || !end) return
    const dx = end.clientX - start.clientX
    const dy = end.clientY - start.clientY
    if (Math.abs(dx) >= 54 && Math.abs(dx) > Math.abs(dy) * 1.35) this.showLesson(this.data.lessonIndex + (dx < 0 ? 1 : -1))
  },
  clearLessonSwipe() { this.lessonTouch = null },
  onHide() {
    this.cancelDemoTimer()
  },
  onUnload() {
    this.unloaded = true
    clearInterval(this.demoClock)
  },
  updateDemoCard(record = this.data.demoRecord, extra = {}) {
    const reminders = extra.reminders || this.data.reminders
    const reminderTime = extra.reminderTime || this.data.reminderTime
    this.setData({
      demoRecord: record, demoProjects: demoQueue(record),
      demoCards: demoCards(record, reminders, reminderTime), ...extra
    })
  },
  updateCheckinMode(event) {
    const { lesson, lessonIndex, guideStep } = this.data
    if (lesson.id !== 'checkin') return
    const { mode } = event.detail
    if (guideStep === 1) this.setGuideStep(2, lesson, lessonIndex, mode)
    else this.setData({ checkinMode: mode })
  },
  demoCheckIn(event) {
    const { skipped, skipReason } = event?.detail || {}
    if (this.data.demoCards[0].checked_today) return
    const stepsLesson = this.data.lesson.id === 'steps'
    if (stepsLesson && !this.data.demoCards[0].werun_enabled) return this.openSchedule()
    const now = new Date()
    const record = {
      ...(stepsLesson && !skipped ? { werun_steps: 6428 } : {}),
      id: checkinId, created_at: now.toISOString(), local_date: beijingTodayKey(),
      skipped: !!skipped, skip_reason: skipReason,
      duration_seconds: this.demoTimer ? elapsedSeconds(this.demoTimer) : undefined,
      content: '', image_urls: []
    }
    this.cancelDemoTimer({ type: 'finish' })
    const progress = this.data.lesson.id === 'goals'
      ? { goalProgress: durationGoalProgress(30, [record], record.local_date) }
      : {}
    this.updateDemoCard(record, { ...progress, guideStep: stepsLesson ? 3 : 2, lessonComplete: true })
  },
  resetDemo() { this.restartLesson() },
  openDemoNotes() {
    if (this.data.lesson.id !== 'notes') this.showLesson(features.findIndex(item => item.id === 'notes'))
    this.setGuideStep(3)
  },
  closeDemoNotes() { this.setGuideStep(1) },
  openDemoNoteEditor() {
    if (this.data.lesson.id !== 'notes' && this.data.demoRecord) {
      const record = this.data.demoRecord
      this.showLesson(features.findIndex(item => item.id === 'notes'))
      this.updateDemoCard(record)
    }
    if (this.data.lesson.id === 'notes' && this.data.guideStep === 1) this.nextGuideStep()
  },
  closeDemoNoteEditor() { this.setGuideStep(1) },
  editSampleText(event) { this.setData({ sampleNoteDraft: event.detail.value }) },
  toggleSamplePrivacy() { this.setData({ samplePrivate: !this.data.samplePrivate }) },
  addSamplePhoto() {
    if (this.data.samplePhotos.length < 9)
      this.setData({ samplePhotos: [...this.data.samplePhotos, { path: samplePhoto }] })
  },
  removeSamplePhoto(event) {
    this.setData({ samplePhotos: this.data.samplePhotos.filter((_, index) => index !== event.detail.index) })
  },
  previewSamplePhoto(event) {
    const urls = this.data.samplePhotos.map(photo => photo.path)
    if (urls.length) wx.previewImage({ urls, current: urls[event.detail?.index] || urls[0] })
  },
  saveSampleNote(event) {
    const { lesson, guideStep, sampleNoteDraft, samplePhotos, samplePrivate, demoRecord } = this.data
    if (lesson.id !== 'notes' || guideStep !== 2) return
    const content = (event.detail.value ?? sampleNoteDraft).trim()
    if (!content && !samplePhotos.length) return
    const record = { ...demoRecord, content, note_private: samplePrivate, photos: samplePhotos,
      image_urls: samplePhotos.map(photo => photo.path) }
    const savedPost = guidePosts({ record }, demoUser).find(post => post.id === record.id)
    this.setData({
      guideStep: 3, lessonComplete: true, demoRecord: record, savedDemoNote: savedPost, sampleNoteDraft: content,
      demoCards: demoCards(record, {}, '20:00', '编辑随笔')
    })
  },
  startDemoTimer() {
    if (this.demoTimer || this.data.demoCards[0].checked_today) return
    const goal = this.data.lesson.id === 'goals'
    if (goal) this.setData({ guideStep: 2 })
    this.demoTimer = { startedAt: Date.now() - (goal ? 600000 : 0) }
    this.setData({ timing: true, queueTimer: { id: this.data.demoProjectId }, timerText: clockText(elapsedSeconds(this.demoTimer)) })
    this.demoClock = setInterval(() => {
      this.setData({ timerText: clockText(elapsedSeconds(this.demoTimer)) })
    }, 1000)
  },
  cancelDemoTimer(event) {
    clearInterval(this.demoClock)
    this.demoClock = null
    this.demoTimer = null
    if (this.data.timing) {
      if (this.data.lesson.id === 'goals' && !event && this.data.guideStep === 2) this.setData({ guideStep: 1 })
      this.setData({
        timing: false, queueTimer: null, timerText: '00:00:00',
        checkinMode: event?.type === 'timercancel' ? 'normal' : this.data.checkinMode
      })
    }
  },
  setScheduleDate(date) {
    if (!date || date < beijingTodayKey()) return
    const times = this.data.scheduleTimes?.[date] || ['18:00', '18:30']
    this.setData({ scheduleDate: date, dateStrip: demoDateStrip(date), ...demoScheduleTime(...times) })
    this.setGuideStep(2)
  },
  changeScheduleDate(event) { this.setScheduleDate(event.detail.value) },
  jumpToDate(event) { this.setScheduleDate(event.currentTarget.dataset.date) },
  shiftScheduleDate(event) {
    const date = new Date(this.data.scheduleDate + 'T00:00:00Z')
    date.setUTCDate(date.getUTCDate() + Number(event.currentTarget.dataset.delta))
    this.setScheduleDate(date.toISOString().slice(0, 10))
  },
  resetScheduleDate() { this.setScheduleDate(beijingTodayKey()) },
  toggleScheduleEditor() { this.setGuideStep(3) },
  changeScheduleTime(event) {
    this.setData({ scheduleDraft: { ...this.data.scheduleDraft, [event.currentTarget.dataset.field]: event.detail.value } })
  },
  saveScheduleTime() {
    const { start, end } = this.data.scheduleDraft
    if (end <= start) return
    this.setData({ ...demoScheduleTime(start, end), scheduleOpen: false, lessonComplete: true, guideStep: 2,
      scheduleTimes: { ...this.data.scheduleTimes, [this.data.scheduleDate]: [start, end] } })
  },
  addSampleSubscription() {
    this.setData({ subscriptionCount: this.data.subscriptionCount + 1, bookedTime: this.data.reminderTime })
  },
  changeReminderTime(event) { this.updateDemoCard(undefined, { reminderTime: event.detail.value }) },
  toggleReminderTime() {
    if (this.data.lesson.id === 'reminders') this.setGuideStep(this.data.reminderOpen ? 3 : 2)
  },
  onCardReminderUpdated(event) {
    const { id, enabled } = event.detail
    this.updateDemoCard(undefined, { reminders: { ...this.data.reminders, [id]: enabled }, lessonComplete: true })
  },
  setQuery(event) {
    const managerQuery = event.detail.value
    const query = managerQuery.trim().toLowerCase()
    const filtered = this.data.managerProjects.filter(item => item.title.toLowerCase().includes(query))
    const managerSearchReady = !!query && ('喝水'.includes(query) || (socialEnabled() && query === managerSampleUid.toLowerCase()))
    this.setData({ managerQuery, managerSearchReady, managerSections: demoManagerSections(filtered),
      noMatches: !managerSearchReady && !filtered.length })
  },
  searchUid() { if (this.data.managerSearchReady) this.joinManagerSample() },
  fillSampleUid() { this.setQuery({ detail: { value: managerSampleUid } }) },
  joinManagerSample() {
    if (this.data.guideStep === 2 && this.data.managerSearchReady) {
      this.setData({ joinedProject: { title: '喝水', emoji: '💧', color: '#dff2ff' } })
    }
  },
  confirmDemoJoin() {
    const project = this.data.joinedProject
    if (project) this.addManagerProject(project)
  },
  openCreate() {
    if (this.data.guideStep !== 2) this.setGuideStep(2)
    this.setQuery({ detail: { value: '' } })
    const revision = this.data.exerciseRevision
    wx.navigateTo({
      url: '/pages-projects/create/create?demo=1',
      events: { demoProjectCreated: project => {
        if (!this.unloaded && revision === this.data.exerciseRevision) this.addManagerProject(project)
      } },
      fail: () => wx.showToast({ title: '新建页面打开失败，请重试', icon: 'none' })
    })
  },
  addManagerProject(input) {
    if (this.data.guideStep !== 2) return
    const projects = this.data.managerProjects
    const project = { visibility: 'friends', member_count: 1, schedule: { mode: 'daily' },
      ...input, id: 'sample-' + projects.length }
    const updated = [...projects, project]
    this.setData({
      guideStep: 3, lessonComplete: false, joinedProject: null, pendingProject: project,
      managerProjects: updated, managerSections: demoManagerSections(updated),
      managerQuery: '', noMatches: false, managerSearchReady: false
    })
  },
  openSchedule(event) {
    const stepsLesson = this.data.lesson.id === 'steps'
    const project = stepsLesson ? { schedule: { mode: 'daily' }, ...this.data.demoCards[0] }
      : this.data.managerProjects.find(item => item.id === event.currentTarget.dataset.id)
    if (!project || (!stepsLesson && this.data.lesson.id !== 'projects')) return
    const revision = this.data.exerciseRevision
    wx.navigateTo({
      url: '/pages-projects/plan-schedule/index?demo=1&id=' + encodeURIComponent(project.id),
      events: {
        demoProjectUpdated: updated => {
          if (this.unloaded || this.data.exerciseRevision !== revision || updated.id !== project.id) return
          if (stepsLesson) {
            return this.setData({ demoCards: [updated], guideStep: updated.werun_enabled ? 2 : 1 })
          }
          const projects = this.data.managerProjects.map(item => item.id === project.id ? updated : item)
          this.setData({ managerProjects: projects, managerSections: demoManagerSections(projects) })
        },
        demoTimeSaved: id => {
          if (this.unloaded || this.data.exerciseRevision !== revision || this.data.pendingProject?.id !== id) return
          this.setData({ pendingProject: null, lessonComplete: true })
        }
      },
      success: ({ eventChannel }) => eventChannel.emit('demoProject', project),
      fail: () => wx.showToast({ title: '待办详情打开失败，请重试', icon: 'none' })
    })
  },
  closeDemoSheet() { if (this.data.scheduleOpen) this.previousGuideStep() },
  openChecklistShare() {
    if (!socialEnabled()) return
    if (this.data.lesson.id !== 'sharing') this.showLesson(features.findIndex(item => item.id === 'sharing'))
    this.setData({ lessonComplete: false })
    this.setGuideStep(2)
  },
  resetChecklistShare() { this.setData({ lessonComplete: false }); this.previousGuideStep() },
  setChecklistSelection(selected) {
    const projects = [demoProject, { id: 'sample-water', title: '喝水', emoji: '💧', color: '#dff2ff' }]
    this.setData({ checklistShare: {
      selected, rows: 1,
      projects: projects.map(item => ({ ...item, checked: selected.includes(item.id) }))
    } })
  },
  selectChecklistShare(event) { this.setChecklistSelection(event.detail.value) },
  toggleAllChecklistProjects() {
    const { projects, selected } = this.data.checklistShare
    this.setChecklistSelection(selected.length === projects.length ? [] : projects.map(item => item.id))
  },
  finishChecklistShare() {
    if (this.data.checklistShare?.selected.length) this.setData({ checklistShare: null, lessonComplete: true })
  },
  selectStatsMode(event) {
    const { mode } = event.currentTarget.dataset
    if (mode !== this.data.statsMode) this.setGuideStep(mode === 'project' ? 2 : 3)
  },
  openSampleRecord() {
    this.setGuideStep(3)
    this.selectDay({ currentTarget: { dataset: { date: this.data.today } } })
  },
  changeReduceMotion(event) { this.setData({ reduceMotion: event.detail.value, lessonComplete: true }) },
  toggleCalendar() { this.setData({ calendarExpanded: !this.data.calendarExpanded }) },
  selectDay(event) {
    if (event.currentTarget.dataset.date > this.data.today) return
    this.setData({ ...demoStatsDate(event.currentTarget.dataset.date), calendarExpanded: false, lessonComplete: true })
  }
})
