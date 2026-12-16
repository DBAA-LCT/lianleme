// 作者：DBAA-LCT｜时钟表盘交互逻辑
const { beijingTodayKey, beijingTimeText } = require('../../utils/habit-calendar')
const { validCalendarDate } = require('../../utils/planner-calendar')
const api = require('../../api/request')
const { lightImpact } = require('../../utils/haptics')
const { arrangePlanProject, setPlanScheduleTime } = require('../../api/schedule')
const { subscribePlanDeadlineReminders } = require('../../services/plan-reminders')
const face = require('./face')
const { readPlanDay } = require('./plan-day')
const { PlanItemKind, PlanTimeMode, planTimeOptions, planTimePayload } = require('../../models/plan-item')

const todayTab = '/pages/spider-track-preview/index'

const circal = {
  data: {
    planTimeOptions, today: '', date: '', time: '', day: '', month: '',
    rows: [], agendaRows: [],
    readoutId: '', planDraft: null, savingPlan: false,
    faceSnapshot: '',
    canvasError: false, planLoading: false, planError: false,
    readyForProjects: false, subscribingPlan: false
  },
  onLoad() {
    this.setData({ date: beijingTodayKey() })
    this.refresh()
  },
  onShow() {
    this.visible = true
    this.planRows = []
    // 从其它页面返回时 canvas 可能还是离开前的尺寸或已被重建，这里重新量一次。
    this.setupCanvas()
    this.refresh()
    this.scheduleClock()
    return this.loadPlanDay()
  },
  scheduleClock() {
    clearTimeout(this.clock)
    if (!this.visible) return
    this.clock = setTimeout(() => {
      const previous = this.data.date
      this.refresh()
      if (previous !== this.data.date) this.loadPlanDay()
      this.scheduleClock()
    }, 60000 - Date.now() % 60000)
  },
  onHide() {
    this.visible = false
    this.planRequest = null
    clearTimeout(this.clock)
    this.cancelFace()
    this.cancelCanvasSetup()
  },
  onUnload() { this.onHide(); this.canvas = null; this.disposed = true; this.unloaded = true },
  onResize() { this.setupCanvas() },
  hasSheet() {
    return !!this.data.planDraft
  },
  // 编辑弹窗打开时收起底部 dock，否则它会浮在遮罩之上。
  syncDock() { this.triggerEvent?.('sheetchange', { open: this.hasSheet() }) },
  setupCanvas(attempt = 0) {
    if (this.disposed) return
    const token = this.canvasToken = {}
    // 画布只负责离屏绘制，尺寸和位置取自页面上显示截图的舞台。
    this.createSelectorQuery()
      .select('#circal-face').fields({ node: true })
      .select('.circal-stage').fields({ size: true, rect: true })
      .exec(([face, stage]) => {
        if (this.disposed || this.canvasToken !== token) return
        const node = face?.node
        const { width, height, left, top } = stage || {}
        // 布局还没算完时 width/height 会是 0，缓存这种尺寸只会把表盘压成零高度。
        if (!node || !width || !height) return this.retryCanvas(attempt)
        const dpr = wx.getWindowInfo?.().pixelRatio || 1
        node.width = Math.round(width * dpr)
        node.height = Math.round(height * dpr)
        this.canvas = { node, ctx: node.getContext('2d'), width, height, left, top,
          pixelWidth: node.width, pixelHeight: node.height }
        this.setData({ canvasError: false })
        this.redraw()
      })
  },
  retryCanvas(attempt) {
    clearTimeout(this.canvasRetry)
    if (attempt >= 5) {
      // 已经有可用画布时保留旧的，别让表盘突然消失。
      if (!this.canvas) this.setData({ canvasError: true })
      return
    }
    this.canvasRetry = setTimeout(() => {
      if (!this.disposed) this.setupCanvas(attempt + 1)
    }, 50)
  },
  cancelCanvasSetup() {
    clearTimeout(this.canvasRetry)
    this.canvasToken = {}
  },
  refresh(now = Date.now()) {
    const today = beijingTodayKey(now)
    const time = beijingTimeText(now)
    // Circal 只显示今天：不切换日期，过了零点跟着时钟换到新的一天。
    const date = today
    const rows = (this.planRows || []).filter(item => item.date === date)
      .sort((first, second) => (first.start ?? 1440) - (second.start ?? 1440))
    const agendaRows = rows.filter(item => item.start == null || item.pending)
    const readoutId = rows.some(item => item.id === this.data.readoutId) ? this.data.readoutId : ''
    this.setData({ today, date, time, day: Number(date.slice(8, 10)), month: Number(date.slice(5, 7)) + '月',
      rows, agendaRows, readoutId })
    this.redraw()
  },
  async loadPlanDay() {
    const { date, today } = this.data
    const request = this.planRequest = {}
    if (!validCalendarDate(date)) {
      this.setData({ planLoading: false, planError: false })
      return
    }
    const app = getApp()
    const session = app.sessionVersion
    const isCurrent = () => this.planRequest === request && this.data.date === date && app.sessionVersion === session
    this.setData({ planLoading: true, planError: false })
    this.redraw()
    try {
      const { rows, partial } = await readPlanDay(app, date, today)
      if (!isCurrent()) return
      this.planRows = rows
      this.setData({ planLoading: false, planError: partial, readyForProjects: !partial })
      this.refresh()
    } catch (_) {
      if (isCurrent()) {
        this.setData({ planLoading: false, planError: true, readyForProjects: false })
        this.redraw()
      }
    }
  },
  openGoals({ currentTarget: { dataset: { id } } }) { this.triggerEvent('opengoal', { id }) },
  loadGoals() { this.triggerEvent('retrygoals') },
  openPreview() { this.triggerEvent('openpreview') },
  chooseNewEntry() { if (this.data.canCreateProject) this.triggerEvent('newproject') },
  // 离屏画布的截图是普通节点，打开弹窗时可以由遮罩压暗。
  redraw() {
    if (!this.canvas || !this.data.date) return
    const { ctx, pixelWidth, pixelHeight } = this.canvas
    const { rows, time, readoutId, christmas } = this.data
    ctx.setTransform(pixelWidth / face.side, 0, 0, pixelHeight / face.side, 0, 0)
    ctx.clearRect(0, 0, face.side, face.side)
    this.targets = face.drawDay(ctx, rows, face.timeMinute(time), christmas)
    face.drawReadout(ctx, time, rows.find(item => item.id === readoutId), christmas)
    this.publishFace()
  },
  publishFace() {
    // 截图是异步的：上一张还没出来时又重画了，只记一次，等它出来后补拍最新的一帧。
    if (this.faceShot) { this.faceStale = true; return }
    const node = this.canvas?.node
    if (!node || typeof wx === 'undefined' || typeof wx.canvasToTempFilePath !== 'function') return
    const shot = this.faceShot = {}
    const done = file => {
      if (this.faceShot !== shot) return
      this.faceShot = null
      if (this.disposed) return
      if (this.faceStale) {
        this.faceStale = false
        this.dropFaceFile(file)
        return this.publishFace()
      }
      if (!file) return
      this.releaseFaceFiles(file)
      this.setData({ faceSnapshot: file })
    }
    wx.canvasToTempFilePath({ canvas: node, fileType: 'png',
      success: ({ tempFilePath }) => done(tempFilePath || ''),
      fail: () => done('') }, this)
  },
  // 每分钟都会产生一张新的临时图；留最近两张，更早的删掉，避免临时文件越积越多。
  releaseFaceFiles(file) {
    const files = this.faceFiles = [...(this.faceFiles || []), file]
    while (files.length > 2) this.dropFaceFile(files.shift())
  },
  dropFaceFile(file) {
    if (!file || typeof wx === 'undefined' || typeof wx.getFileSystemManager !== 'function') return
    try { wx.getFileSystemManager().unlink({ filePath: file, fail() {} }) } catch (_) {}
  },
  // 标题栏的「时间轴」进入今天的完整时间轴。
  openTimeline() {
    if (this.data.today) wx.navigateTo({ url: `/pages/calendar-timeline/timeline?date=${this.data.today}` })
  },
  canvasPoint(touch) {
    const canvas = this.canvas
    if (!touch || !canvas) return null
    const { left, top, width, height } = canvas
    const x = touch.clientX - left
    const y = touch.clientY - top
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null
    const scaled = { x: x * face.side / width, y: y * face.side / height }
    return { ...scaled, ...face.dialPoint(scaled.x, scaled.y) }
  },
  arcAt({ radius, minute }) {
    let closest
    let distanceLimit = 36
    for (const target of this.targets || []) {
      const minutesAway = Math.min(...[minute, minute + 1440, minute - 1440].map(value =>
        Math.max(target.start - value, value - target.end, 0)))
      // 刻线没有固定的起止角度，按触点到线段的距离来算。
      const distance = target.tick ? face.tickDistance(target, radius, minute) :
        Math.hypot(radius - target.radius, minutesAway * target.radius * Math.PI / 720)
      if (distance >= distanceLimit) continue
      distanceLimit = distance
      closest = target
    }
    return closest
  },
  startFace({ touches }) {
    this.cancelFace()
    const point = touches.length === 1 && this.canvasPoint(touches[0])
    if (!point || this.hasSheet()) return
    const gesture = this.gesture = { ...point, arc: this.arcAt(point) }
    if (gesture.arc) this.holdFace = setTimeout(() => this.openHeldArc(gesture), 500)
  },
  moveFace({ touches }) {
    if (touches.length !== 1) return this.cancelFace()
    const point = this.canvasPoint(touches[0])
    const start = this.gesture
    if (start && (!point || Math.hypot(start.x - point.x, start.y - point.y) > 24)) {
      clearTimeout(this.holdFace)
      start.moved = true
    }
  },
  cancelFace() {
    clearTimeout(this.holdFace)
    this.gesture = null
  },
  openHeldArc(gesture) {
    if (!gesture?.arc || this.gesture !== gesture || gesture.moved || this.hasSheet()) return
    const entry = this.data.rows.find(item => item.id === gesture.arc.id)
    if (!entry) return
    this.cancelFace()
    // 长按待办就地弹出规划弹窗，不再跳转时间轴；需要完整设置时从弹窗的「更多规划设置」进入。
    if (entry.itemKind !== PlanItemKind.CHECKIN) return this.openRow(entry)
    lightImpact()
    this.openPlanDraft(entry)
  },
  endFace({ changedTouches }) {
    const start = this.gesture
    this.cancelFace()
    const end = this.canvasPoint(changedTouches[0])
    if (!start || !end || this.hasSheet()) return
    const dragged = Math.hypot(start.x - end.x, start.y - end.y) > 24
    if (!dragged && start.moved) return
    const hit = dragged ? start.arc : this.arcAt(end) || start.arc
    if (hit) {
      const entry = this.data.rows.find(item => item.id === hit.id)
      if (!entry) return
      if (!dragged) return this.selectReadout(entry.id)
      if (entry.itemKind === PlanItemKind.CHECKIN) this.openPlanDraft(entry)
    }
    // 点按表盘空白处，恢复时钟。
    if (!dragged && this.data.readoutId) return this.selectReadout('')
  },
  clearReadout() {
    if (this.data.readoutId) this.selectReadout('')
  },
  selectReadout(id) {
    this.setData({ readoutId: id })
    this.redraw()
  },
  openEntry({ currentTarget: { dataset: { id } } }) {
    const entry = this.data.rows.find(item => item.id === id)
    if (!entry || this.hasSheet()) return
    if (entry.itemKind === PlanItemKind.CHECKIN) return this.openToday(entry)
    this.openRow(entry)
  },
  holdEntry({ currentTarget: { dataset: { id } } }) {
    const entry = this.data.rows.find(item => item.id === id)
    if (entry?.itemKind === PlanItemKind.CHECKIN && !this.hasSheet()) this.openPlanDraft(entry)
  },
  // 实时待办去今日页打卡：今日页显示时读取 globalData.planCheckinProjectId，定位到这个待办。
  openToday(entry) {
    const app = typeof getApp === 'function' ? getApp() : null
    if (!app?.globalData) return this.openRow(entry)
    app.globalData.planCheckinProjectId = entry.timelineId
    wx.switchTab({ url: todayTab })
  },
  openRow(entry) {
    if (!entry.timelineKind) return
    const history = entry.date < this.data.today ? '&history=1' : ''
    wx.navigateTo({
      url: `/pages/calendar-timeline/timeline?date=${entry.date}${history}&focusId=${encodeURIComponent(entry.timelineId)}&focusKind=${entry.timelineKind}`
    })
  },
  showSheet(values) { this.setData(values, () => this.syncDock()) },
  hideSheet(values, done) { this.setData(values, () => { this.syncDock(); done?.() }) },
  openPlanDraft(entry) {
    const { timeMode, start, end } = entry
    this.showSheet({ planDraft: { ...entry,
      startTime: face.textTime(timeMode === PlanTimeMode.RANGE ? start : 540),
      endTime: face.textTime(timeMode === PlanTimeMode.RANGE ? end : 600),
      deadline: face.textTime(timeMode === PlanTimeMode.DEADLINE ? start : 1080) } })
  },
  closePlanDraft() {
    if (!this.data.savingPlan) this.hideSheet({ planDraft: null })
  },
  editPlanMode({ currentTarget: { dataset: { mode } } }) { this.setData({ 'planDraft.timeMode': mode }) },
  editPlanTime({ currentTarget: { dataset: { field } }, detail: { value } }) {
    this.setData({ [`planDraft.${field}`]: value })
  },
  openFullPlan() {
    const { planDraft, savingPlan } = this.data
    if (!planDraft || savingPlan) return
    this.closePlanDraft()
    this.openRow(planDraft)
  },
  async savePlanDraft() {
    const { planDraft: plan, savingPlan } = this.data
    if (!plan || savingPlan || plan.date < beijingTodayKey() || plan.timeMode === PlanTimeMode.UNASSIGNED) return
    const time = planTimePayload(plan.timeMode, plan.startTime, plan.endTime, plan.deadline)
    if (!time) {
      return wx.showToast({ title: '结束时间需晚于开始时间', icon: 'none' })
    }
    const app = getApp()
    const session = app.sessionVersion
    this.setData({ savingPlan: true })
    try {
      if (plan.dayDate) await arrangePlanProject(plan.timelineId, plan.dayDate, time)
      else await setPlanScheduleTime(plan.timelineId, time)
      if (!this.disposed && app.sessionVersion === session) {
        this.hideSheet({ planDraft: null })
        this.triggerEvent?.('planchange')
        if (this.visible) await this.loadPlanDay()
      }
    } catch (error) {
      if (this.visible && app.sessionVersion === session) api.errorToast(error)
    } finally {
      if (!this.disposed) this.setData({ savingPlan: false })
    }
  },
  // 标题栏的「订阅提醒」与日程页是同一套逻辑。
  subscribePlanDeadlineReminders,
}

const { data, ...methods } = circal
Component({
  options: { styleIsolation: 'apply-shared' },
  properties: {
    christmas: Boolean,
    goals: Array,
    goalsLoading: Boolean,
    goalsError: Boolean,
    canCreateProject: Boolean
  },
  observers: {
    christmas() { if (this.visible) this.redraw() },
    canCreateProject(ready) {
      if (ready && this.visible) this.loadPlanDay()
    }
  },
  data,
  lifetimes: {
    ready() { this.onLoad(); this.onShow() },
    detached() { this.onUnload() }
  },
  pageLifetimes: {
    show() { this.onShow() },
    hide() { this.onHide() },
    resize() { this.onResize() }
  },
  methods
})
