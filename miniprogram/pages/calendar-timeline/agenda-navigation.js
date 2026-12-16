// 作者：DBAA-LCT｜日程预览切换、滚动日期与历史加载
const { validCalendarDate } = require('../../utils/planner-calendar')
const { TouchGesture } = require('../../utils/tab-gestures')
const { prefersReducedMotion } = require('../../utils/motion-preference')
const { firstDate, offsetDate, shiftAnchor } = require('./layout')

const edgeTolerance = 3
const agendaRailWidth = 168
const agendaBarHeight = 132
const agendaRailHeight = 232
const agendaSwipeTravel = 220
const agendaSwipeSlop = 10
const agendaModeSnapDuration = 200
// 侧栏展开至一半后只改变高度，以免遮住卡片。
const agendaRailStage = 0.5
const agendaRevealStart = 0.35
const agendaRevealEnd = 0.95
const clamp = (value, low, high) => Math.max(low, Math.min(high, value))
const touchX = touch => touch?.clientX ?? touch?.pageX
const touchY = touch => touch?.clientY ?? touch?.pageY

// 进度 0 对应今日，1 对应预览。卡片和侧栏共用同一组插值。
function agendaModeStyle(progress) {
  const p = clamp(progress, 0, 1)
  const rpx = (from, to) => Math.round(from + (to - from) * p)
  const percent = value => Math.round(clamp(value, 0, 1) * 100) / 100
  const stage = (from, to, at) => Math.round(from + (to - from) * clamp(at, 0, 1))
  const rail = p / agendaRailStage
  const reveal = (p - agendaRevealStart) / (agendaRevealEnd - agendaRevealStart)
  return {
    agendaProgress: p,
    agendaStageTop: rpx(agendaBarHeight, 0),
    agendaRailSize: stage(0, agendaRailWidth, rail),
    agendaRailScale: percent(rail),
    agendaRowsOpacity: percent(reveal),
    agendaItemsPad: rpx(24, 20),
    agendaBlockLeft: stage(24, 0, rail),
    agendaBlockWidth: stage(750 - 48, agendaRailWidth, rail),
    agendaBlockHeight: stage(
      agendaBarHeight,
      agendaRailHeight,
      (p - agendaRailStage) / (1 - agendaRailStage)
    ),
    agendaRailFill: percent(rail),
    // The number stays opaque in both variants because the two layouts put it at the same
    // pixel; only the text around it swaps, and the windows do not overlap so it never doubles.
    agendaBarFade: percent((0.6 - rail) / 0.3),
    agendaRailFade: percent((p - 0.55) / 0.3)
  }
}

module.exports = {
  earliestScheduleDate() {
    return this.data.historyUnlocked ? firstDate : this.data.today || firstDate
  },
  isTodayAgenda() {
    return this.data.view === 'agenda' && this.data.agendaMode === 'today'
  },
  isScheduleDateAllowed(date) {
    if (this.isTodayAgenda()) return date === this.data.today && validCalendarDate(date)
    return validCalendarDate(date) && date >= this.earliestScheduleDate()
  },
  trackAgendaScroll({ detail: { scrollTop } }) {
    this.agendaTop = scrollTop
    if (scrollTop > edgeTolerance && this.historyTouch) this.cancelHistoryPull()
    if (
      this.data.agendaMode !== 'preview' ||
      this.data.loading ||
      this.agendaDateTimer ||
      !this.createSelectorQuery
    )
      return
    const version = this.agendaDateVersion
    this.agendaDateTimer = setTimeout(() => {
      this.agendaDateTimer = null
      this.measureAgendaDate(date => {
        if (
          version === this.agendaDateVersion &&
          this.data.agendaMode === 'preview' &&
          !this.data.loading
        ) {
          this.recordAgendaScrollDate(date)
        }
      })
    }, 70)
  },
  cancelAgendaDateMeasure() {
    clearTimeout(this.agendaDateTimer)
    this.agendaDateTimer = null
    this.agendaDateVersion = (this.agendaDateVersion || 0) + 1
  },
  measureAgendaDate(callback) {
    this.createSelectorQuery()
      .select('.calendar-agenda-list')
      .boundingClientRect()
      .selectAll('.calendar-list-day')
      .boundingClientRect()
      .exec(([viewport, rows]) => {
        if (!viewport || !rows?.length) return
        let active = rows[0]
        for (const row of rows) {
          if (row.top > viewport.top + 1) break
          active = row
        }
        callback(active.dataset.date)
      })
  },
  recordAgendaScrollDate(date) {
    const previous = this.data.agendaVisibleDate || this.data.anchor
    if (!validCalendarDate(date) || date === previous) return
    const direction = date > previous ? 1 : -1
    if (this.agendaScrollDirection !== direction) {
      this.agendaScrollDirection = direction
      this.agendaScrollOrigin = previous
    }
    const boundary = offsetDate(this.agendaScrollOrigin, 3 * direction)
    this.setData({
      agendaVisibleDate: date,
      agendaDateJumpVisible: direction === 1 ? date > boundary : date < boundary
    })
  },
  startHistoryPull({ touches }) {
    this.cancelHistoryPull()
    if (
      this.isTodayAgenda() ||
      this.data.historyUnlocked ||
      this.data.modalOpen ||
      (this.agendaTop || 0) > edgeTolerance ||
      touches.length !== 1
    )
      return
    const windowHeight = typeof wx === 'undefined' ? 640 : wx.getWindowInfo?.()?.windowHeight || 640
    this.historyTouch = {
      x: touchX(touches[0]),
      y: touchY(touches[0]),
      distance: clamp(Math.round(windowHeight / 3), 180, 280)
    }
  },
  moveHistoryPull({ touches }) {
    if (!this.historyTouch) return
    const dx = Math.abs(touchX(touches[0]) - this.historyTouch.x)
    const dy = touchY(touches[0]) - this.historyTouch.y
    if (touches.length !== 1 || dx > Math.max(12, dy) || dy < -8) return this.cancelHistoryPull()
    const wasReady = this.data.historyPull === 'ready'
    const { distance } = this.historyTouch
    const ready = dy >= (wasReady ? distance - 8 : distance)
    const historyPull = ready ? 'ready' : dy > 8 ? 'pulling' : ''
    const historyPullOffset = Math.min(distance + 48, Math.round(Math.max(0, dy - 8) * 0.85))
    if (
      historyPull !== this.data.historyPull ||
      historyPullOffset !== this.data.historyPullOffset
    ) {
      this.setData({ historyPull, historyPullOffset })
    }
  },
  endHistoryPull({ touches = [], changedTouches = [] } = {}) {
    if (touches.length) return this.cancelHistoryPull()
    if (changedTouches.length) this.moveHistoryPull({ touches: changedTouches })
    if (this.historyTouch && this.data.historyPull === 'ready') return this.unlockHistory()
    this.cancelHistoryPull()
  },
  cancelHistoryPull() {
    this.historyTouch = null
    if (this.data.historyPull) this.setData({ historyPull: '', historyPullOffset: 0 })
  },
  unlockHistory() {
    this.cancelHistoryPull()
    if (this.isTodayAgenda()) return
    this.setData({ historyUnlocked: true, anchor: shiftAnchor(this.data.today, 'agenda', -1) })
    this.resetAgendaScroll()
    return this.loadRange()
  },
  resetAgendaScroll() {
    this.cancelAgendaDateMeasure()
    this.agendaScrollDirection = 0
    this.agendaTop = 0
    this.setData(
      { agendaVisibleDate: this.data.anchor, agendaDateJumpVisible: false, agendaScrollTarget: '' },
      () => this.setData({ agendaScrollTarget: 'calendar-agenda-top' })
    )
  },
  resetHistory() {
    this.cancelHistoryPull()
    this.setData({ historyUnlocked: false, anchor: this.data.today })
    if (this.data.view === 'agenda') this.resetAgendaScroll()
  },
  agendaModeStyle(progress) {
    return agendaModeStyle(progress)
  },
  openAgendaPreview() {
    if (!this.data.modalOpen && !this.data.rangeGoalDraft) return this.setAgendaMode('preview')
  },
  openCircalGoal({ detail: { id } }) {
    return this.openRangeGoal({ currentTarget: { dataset: { id } } })
  },
  syncCircalSheet({ detail: { open } }) {
    this.circalSheetOpen = open
    this.getTabBar?.()?.setData({
      hidden: open || !!this.data.modalOpen || !!this.data.rangeGoalDraft
    })
  },
  refreshCircalPlan() {
    this.projectsRequest = null
    return this.loadRange(false, true)
  },
  setAgendaMode(mode, animate = true) {
    const target = mode === 'preview' ? 1 : 0
    const snapping = animate && this.data.agendaProgress !== target && !prefersReducedMotion()
    clearTimeout(this.modeSnapTimer)
    this.modeSnapTimer = null
    this.setData({ agendaMode: mode, agendaModeAnimating: snapping, ...agendaModeStyle(target) })
    if (snapping) {
      this.modeSnapTimer = setTimeout(() => {
        this.modeSnapTimer = null
        if (!this.unloaded) this.setData({ agendaModeAnimating: false })
      }, agendaModeSnapDuration)
    }
    if (mode === 'today') {
      const reload = this.data.anchor !== this.data.today || this.data.historyUnlocked
      this.resetHistory()
      if (reload) return this.loadRange()
    }
  },
  startAgendaSwipe(event) {
    this.modeGesture = null
    this.modeSwipe = null
    if (
      this.data.modalOpen ||
      this.data.rangeGoalDraft ||
      this.circalSheetOpen ||
      this.data.loading ||
      event.touches.length !== 1
    )
      return
    this.modeGesture = new TouchGesture(event)
    this.modeSwipe = {
      mode: this.data.agendaMode,
      from: this.data.agendaProgress,
      origin: 0,
      armed: false
    }
  },
  moveAgendaSwipe(event) {
    const gesture = this.modeGesture
    const swipe = this.modeSwipe
    if (!gesture || !swipe) return
    const move = gesture.update(event)
    if (!move) return this.cancelAgendaSwipe()
    if (!swipe.armed) {
      if (Math.abs(move.dx) < agendaSwipeSlop && Math.abs(move.dy) < agendaSwipeSlop) return
      const forward = swipe.mode === 'today' ? move.dx > 0 : move.dx < 0
      if (!forward || move.axis !== 'x') {
        this.modeGesture = null
        this.modeSwipe = null
        return
      }
      swipe.armed = true
      swipe.origin = move.dx
      // The list slides in from the side, so the rail it reveals has to be the focus day's.
      if (swipe.mode === 'today') this.resetAgendaScroll()
    }
    const progress = clamp(swipe.from + (move.dx - swipe.origin) / agendaSwipeTravel, 0, 1)
    if (progress === this.data.agendaProgress) return
    if (this.data.agendaModeAnimating) {
      clearTimeout(this.modeSnapTimer)
      this.modeSnapTimer = null
      this.setData({ agendaModeAnimating: false, ...agendaModeStyle(progress) })
    } else {
      this.setData(agendaModeStyle(progress))
    }
  },
  endAgendaSwipe(event) {
    const gesture = this.modeGesture
    const swipe = this.modeSwipe
    this.modeGesture = null
    this.modeSwipe = null
    if (!gesture || !swipe?.armed) return
    const move = gesture.update(event, true)
    if (!move) return this.setAgendaMode(swipe.mode, true)
    const progress = clamp(swipe.from + (move.dx - swipe.origin) / agendaSwipeTravel, 0, 1)
    const moved = Math.abs(progress - swipe.from)
    const fling = swipe.mode === 'today' ? move.velocity > 0.4 : move.velocity < -0.4
    this.timelineTapUntil = Date.now() + 350
    const commit = moved >= 0.5 || (fling && moved > 0.12)
    this.setAgendaMode(commit ? (swipe.mode === 'today' ? 'preview' : 'today') : swipe.mode, true)
  },
  cancelAgendaSwipe() {
    const swipe = this.modeSwipe
    this.modeGesture = null
    this.modeSwipe = null
    if (swipe?.armed) this.setAgendaMode(swipe.mode, true)
  }
}
