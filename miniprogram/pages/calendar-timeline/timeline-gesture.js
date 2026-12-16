// 作者：DBAA-LCT｜时间轴手势逻辑
const { savePlanEvent } = require('../../api/schedule')
const { beijingTodayKey } = require('../../utils/habit-calendar')
const { validCalendarDate } = require('../../utils/planner-calendar')
const { PlanItemKind } = require('../../models/plan-item')
const { timeText, timeMinute, position, dragTimeRange, offsetDate } = require('./layout')
const edgeTolerance = 3
const halfTurnDistance = 72
const pageTurnHoldDuration = 1000
const edgeSwipeSlop = 8
const touchX = touch => touch?.clientX ?? touch?.pageX
const touchY = touch => touch?.clientY ?? touch?.pageY
const pointInBounds = (bounds, x, y) =>
  bounds && x >= bounds.left && x <= bounds.right && y >= bounds.top && y <= bounds.bottom

module.exports = {
  trackTimelineScroll({ detail: { scrollLeft, scrollWidth } }) {
    this.nativeTimelineLeft = scrollLeft
    const width = wx.getWindowInfo().windowWidth
    this.atTimelineEdge = scrollLeft > 0 && scrollWidth - scrollLeft <= width + edgeTolerance
  },
  rememberTimelineTouch(event) {
    this.clearEdgeSwipe()
    this.timelineTouch = event.touches.length === 1 ? event.touches[0] : null
    const { anchor, nextDate, loading, modalOpen } = this.data
    if (loading || modalOpen || this.timelineGesture || !this.timelineTouch) return
    const previous =
      (this.nativeTimelineLeft || 0) <= edgeTolerance && anchor > this.earliestScheduleDate()
    const target = previous ? offsetDate(anchor, -1) : this.atTimelineEdge ? nextDate : ''
    if (!target) return
    this.edgeSwipe = {
      date: anchor,
      target,
      previous,
      x: touchX(this.timelineTouch),
      y: touchY(this.timelineTouch)
    }
  },
  startTimelineDrag(event) {
    if (
      this.data.savingEvent ||
      this.data.modalOpen ||
      this.timelineGesture ||
      this.data.pageTurnProgress ||
      this.data.projectTimeSavingId ||
      event.touches?.length > 1
    )
      return
    const { date, id, kind, hour: slotHour, lane, edge } = event.currentTarget.dataset
    if (kind === 'scheduled' || kind === 'unassigned')
      return this.startProjectDrag(event, date, id, kind === 'unassigned', edge)
    if (kind === 'event' ? !this.data.readyForEvents : !this.data.readyForProjects) return
    if (kind && kind !== 'event') return
    const personalEvent = id ? this.events.find(item => item.id === id && item.date === date) : null
    const originY = touchY(event.touches?.[0]) ?? touchY(this.timelineTouch) ?? event.detail?.y
    if (!validCalendarDate(date) || !Number.isFinite(originY) || (id && !personalEvent)) return
    const eventRange = personalEvent
      ? { start: timeMinute(personalEvent.start), end: timeMinute(personalEvent.end) }
      : null
    const gesture = (this.timelineGesture = {
      date,
      personalEvent,
      eventRange,
      edge,
      lane: lane || 'timed',
      originY,
      currentY: originY
    })
    this.createSelectorQuery()
      .select('.calendar-grid')
      .boundingClientRect()
      .select('.calendar-hour')
      .boundingClientRect()
      .select('.calendar-scroll')
      .node()
      .exec(([grid, hour, scroll]) => {
        if (this.timelineGesture !== gesture) return
        if (!grid || !(hour?.height > 0)) return this.cancelTimelineDrag()
        gesture.minutesPerPixel = 60 / hour.height
        gesture.anchor = (gesture.originY - grid.top) * gesture.minutesPerPixel
        if (slotHour != null) {
          const slotStart = Number(slotHour) * 60
          gesture.anchor = Math.max(slotStart, Math.min(slotStart + 59, gesture.anchor))
        }
        this.lockTimelineScroll(gesture, scroll?.node)
        this.updateTimelinePreview()
        if (gesture.ended) this.finishTimelineDrag()
      })
  },
  startProjectDrag(event, date, id, fromTray, edge) {
    if (this.data.loading || !validCalendarDate(date) || date < beijingTodayKey()) return
    const column = this.columns.find(column => column.key === date)
    const project = (fromTray ? column?.unassigned : column?.blocks)?.find(
      block => block.itemKind === PlanItemKind.CHECKIN && block.id === id
    )
    const currentX = touchX(event.touches?.[0]) ?? touchX(this.timelineTouch) ?? event.detail?.x
    const currentY = touchY(event.touches?.[0]) ?? touchY(this.timelineTouch) ?? event.detail?.y
    if (!project || !Number.isFinite(currentX) || !Number.isFinite(currentY)) return
    const eventRange = fromTray ? null : { start: project.startMinute, end: project.endMinute }
    const gesture = (this.timelineGesture = {
      project,
      date,
      fromTray,
      edge,
      eventRange,
      currentX,
      currentY,
      originY: currentY
    })
    this.createSelectorQuery()
      .select('.calendar-turn-sheet')
      .boundingClientRect()
      .select('.calendar-days')
      .boundingClientRect()
      .select('.calendar-columns')
      .boundingClientRect()
      .select('.calendar-hour')
      .boundingClientRect()
      .select('.calendar-turn-sheet')
      .node()
      .select('.calendar-tray-scroll')
      .node()
      .select('#calendar-unassigned')
      .boundingClientRect()
      .exec(([viewport, header, grid, hour, scroll, tray, trayBounds]) => {
        if (this.timelineGesture !== gesture) return
        if (!viewport || !header || !grid || !(hour?.height > 0)) return this.cancelTimelineDrag()
        gesture.gridTop = grid.top
        gesture.minutesPerPixel = 60 / hour.height
        gesture.target = {
          left: Math.max(viewport.left, grid.left),
          right: Math.min(viewport.right, grid.right),
          top: Math.max(viewport.top + header.height, grid.top),
          bottom: Math.min(viewport.bottom, grid.bottom)
        }
        gesture.trayBounds = trayBounds
        gesture.tray = fromTray ? tray?.node : null
        if (gesture.tray) gesture.tray.scrollEnabled = false
        this.lockTimelineScroll(gesture, scroll?.node)
        this.updateTimelinePreview()
        if (gesture.ended) this.finishTimelineDrag()
      })
  },
  lockTimelineScroll(gesture, scroll) {
    gesture.scroll = scroll
    if (scroll) scroll.scrollEnabled = false
    else this.setData({ timelineDragging: true })
  },
  moveTimelineDrag(event) {
    if (event.touches.length !== 1) this.clearEdgeSwipe()
    const gesture = this.timelineGesture
    if (!gesture) {
      if (this.edgeSwipe) {
        const progress = this.edgeSwipeProgress(event.touches[0])
        if (progress !== this.data.pageTurnProgress) {
          this.setData({
            pageTurnProgress: progress,
            pageTurnDirection: this.edgeSwipe.previous ? 'previous' : 'next',
            pageTurnDate: this.edgeSwipe.target
          })
          if (progress === 100) this.holdPageTurn()
          else this.cancelPageTurnHold()
        }
      }
      return
    }
    if (event.touches.length !== 1) return this.cancelTimelineDrag()
    this.updateTimelinePoint(gesture, event.touches[0])
    this.updateTimelinePreview()
  },
  updateTimelinePoint(gesture, touch) {
    const x = touchX(touch)
    const y = touchY(touch)
    if (Number.isFinite(x)) gesture.currentX = x
    if (Number.isFinite(y)) gesture.currentY = y
  },
  updateTimelinePreview() {
    const gesture = this.timelineGesture
    if (gesture?.project) return this.updateProjectDragPreview(gesture)
    if (!gesture?.minutesPerPixel) return
    const delta = (gesture.currentY - gesture.originY) * gesture.minutesPerPixel
    const range = dragTimeRange(gesture.anchor, delta, gesture.eventRange, gesture.edge)
    if (range.start === gesture.range?.start && range.end === gesture.range.end) return
    gesture.range = range
    this.setData({
      dragPreview: {
        date: gesture.date,
        lane: gesture.lane,
        id: gesture.personalEvent?.id || '',
        label: `${timeText(range.start)}–${timeText(range.end)}`,
        style: `top:${position(range.start)}rpx;height:${position(range.end - range.start)}rpx`
      }
    })
  },
  updateProjectDragPreview(gesture) {
    const {
      project,
      target,
      trayBounds,
      fromTray,
      edge,
      eventRange,
      originY,
      currentX: x,
      currentY: y,
      minutesPerPixel
    } = gesture
    if (!target) return
    const overGrid = pointInBounds(target, x, y)
    gesture.overTarget = !fromTray && !edge && pointInBounds(trayBounds, x, y)
    let range = null
    if (overGrid && !gesture.overTarget) {
      if (fromTray) {
        const minute = (y - gesture.gridTop) * minutesPerPixel
        const start = Math.max(0, Math.min(1425, Math.floor(minute / 15) * 15))
        range = { start, end: Math.min(start + 60, 1439) }
      } else {
        range = dragTimeRange(0, (y - originY) * minutesPerPixel, eventRange, edge)
      }
    }
    gesture.range = range
    this.setData({
      projectDrag: edge
        ? null
        : {
            id: project.id,
            title: project.title,
            colorStyle: project.colorStyle,
            x,
            y,
            overTarget: gesture.overTarget,
            fromTray
          },
      dragPreview: range
        ? {
            date: gesture.date,
            lane: 'timed',
            id: project.id,
            isDeadline: project.isPinned,
            label: project.isPinned
              ? `${timeText(range.start)} 截止`
              : `${timeText(range.start)}–${timeText(range.end)}`,
            style: `top:${position(range.start)}rpx;height:${position(range.end - range.start)}rpx`
          }
        : null
    })
  },
  endTimelineDrag(event) {
    this.timelineTouch = null
    this.clearEdgeSwipe()
    const gesture = this.timelineGesture
    if (!gesture) return
    this.updateTimelinePoint(gesture, event.changedTouches?.[0])
    gesture.ended = true
    this.updateTimelinePreview()
    if (gesture.range || gesture.target) return this.finishTimelineDrag()
  },
  edgeSwipeProgress(touch) {
    const x = (this.edgeSwipe.x - touchX(touch)) * (this.edgeSwipe.previous ? -1 : 1)
    const y = Math.abs(this.edgeSwipe.y - touchY(touch))
    if (!(x > edgeSwipeSlop && x >= y * 1.5)) return 0
    const holdDistance =
      this.data.pageTurnProgress === 100 ? halfTurnDistance - edgeSwipeSlop : halfTurnDistance
    if (x >= holdDistance) return 100
    return Math.floor(((x - edgeSwipeSlop) * 100) / (halfTurnDistance - edgeSwipeSlop))
  },
  holdPageTurn() {
    const swipe = this.edgeSwipe
    this.pageTurnTimer = setTimeout(() => {
      this.pageTurnTimer = null
      if (this.edgeSwipe !== swipe || swipe.date !== this.data.anchor || this.timelineGesture)
        return
      this.clearEdgeSwipe()
      this.turnToDate(swipe.target)
    }, pageTurnHoldDuration)
  },
  cancelPageTurnHold() {
    if (this.pageTurnTimer != null) clearTimeout(this.pageTurnTimer)
    this.pageTurnTimer = null
  },
  clearEdgeSwipe() {
    this.cancelPageTurnHold()
    this.edgeSwipe = null
    if (this.data.pageTurnProgress) this.setData({ pageTurnProgress: 0 })
  },
  finishTimelineDrag() {
    const { date, personalEvent, eventRange, range, project, overTarget } = this.timelineGesture
    this.cancelTimelineDrag()
    if (project) {
      if (overTarget) return this.requestAllDayProject(project)
      if (!range || (range.start === eventRange?.start && range.end === eventRange.end)) return
      const time = project.isPinned
        ? { deadline: timeText(range.start) }
        : { start_time: timeText(range.start), end_time: timeText(range.end) }
      return this.saveProjectTime(project, time)
    }
    if (!personalEvent) return this.openProjectDraft(date, range.start, range.end)
    if (range.start === eventRange.start && range.end === eventRange.end) return
    const updated = { ...personalEvent, start: timeText(range.start), end: timeText(range.end) }
    return this.writeEvent(() => savePlanEvent(updated), personalEvent.id)
  },
  cancelTimelineDrag() {
    this.timelineTouch = null
    this.clearEdgeSwipe()
    const gesture = this.timelineGesture
    if (!gesture) return
    this.timelineGesture = null
    if (gesture.scroll) gesture.scroll.scrollEnabled = true
    if (gesture.tray) gesture.tray.scrollEnabled = true
    this.timelineTapUntil = Date.now() + 250
    this.setData({ timelineDragging: false, dragPreview: null, projectDrag: null })
  }
}
