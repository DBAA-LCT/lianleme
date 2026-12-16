// 作者：DBAA-LCT｜日程时间轴逻辑
const { pad } = require('../../utils/habit-calendar')
const { readDate, validCalendarDate, calendarDates } = require('../../utils/planner-calendar')
const { weekdays, isPlannedOn, planVersionOn, planTimingOn, scheduleLabel } = require('../../models/schedule')
const { PlanItemKind, PlanTimeMode, CheckinState, checkinState, checkinLabel } = require('../../models/plan-item')
const { projectTint } = require('../../utils/icon-tint')
const { colors, calendarColorStyle } = require('./palette')

const HOUR_HEIGHT = 112
const MINUTES_PER_DAY = 1440
const DRAG_STEP = 15
const TIMELINE_GUTTER = 80
const EMPTY_LANE_WIDTH = 176
const MIN_TIMED_LANE = 128
const cardGap = 4
const firstDate = '2000-01-01'
const lastDate = '2099-12-31'
const timeText = minute => `${pad(Math.floor(minute / 60))}:${pad(Math.floor(minute % 60))}`
const timeMinute = time => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5))
const position = minute => minute * HOUR_HEIGHT / 60
const completedLast = (first, second) => Number(!!first.checked) - Number(!!second.checked)

function dragTimeRange(anchor, delta, eventRange, edge) {
  const lastMinute = MINUTES_PER_DAY - 1
  if (eventRange) {
    const duration = eventRange.end - eventRange.start
    const shift = Math.round(delta / DRAG_STEP) * DRAG_STEP
    const minimum = Math.min(DRAG_STEP, duration)
    if (edge === 'start') {
      return { start: Math.max(0, Math.min(eventRange.end - minimum, eventRange.start + shift)), end: eventRange.end }
    }
    if (edge === 'end') {
      return { start: eventRange.start, end: Math.max(eventRange.start + minimum, Math.min(lastMinute, eventRange.end + shift)) }
    }
    const start = Math.max(0, Math.min(lastMinute - duration, eventRange.start + shift))
    return { start, end: start + duration }
  }
  const slot = minute => Math.max(0, Math.min(MINUTES_PER_DAY - DRAG_STEP, Math.floor(minute / DRAG_STEP) * DRAG_STEP))
  const first = slot(anchor)
  const last = slot(anchor + delta)
  return { start: Math.min(first, last), end: Math.min(lastMinute, Math.max(first, last) + DRAG_STEP) }
}

function offsetDate(key, days) {
  const date = readDate(key)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

function dayCell(key, today) {
  const date = readDate(key)
  const weekday = weekdays[(date.getUTCDay() + 6) % 7]
  return { key, day: date.getUTCDate(), month: date.getUTCMonth() + 1, weekday, isToday: key === today,
    label: `${date.getUTCMonth() + 1}月${date.getUTCDate()}日`, disabled: !validCalendarDate(key) }
}

function shiftAnchor(anchor, view, delta, earliest = firstDate) {
  const step = view === 'agenda' ? 14 : 1
  const target = offsetDate(anchor, step * delta)
  return target < earliest ? earliest : target > lastDate ? lastDate : target
}

function calendarPeriod(anchor, today, view) {
  const timeline = view === 'day'
  const keys = timeline ? [anchor] : Array.from({ length: 14 }, (_, index) => offsetDate(anchor, index)).filter(validCalendarDate)
  const dateStrip = timeline ? calendarDates(anchor).week.map(key => ({ ...dayCell(key, today), selected: key === anchor })) : []
  const nextDate = timeline && anchor < lastDate ? offsetDate(anchor, 1) : ''
  return { keys, timeline, dateStrip, rangeLabel: dateRangeLabel(keys), nextDate }
}

function dateRangeLabel(keys) {
  const first = readDate(keys[0])
  const last = readDate(keys[keys.length - 1])
  const monthDay = date => `${date.getUTCMonth() + 1}月${date.getUTCDate()}日`
  const start = `${first.getUTCFullYear()}年${monthDay(first)}`
  if (keys.length === 1) return start
  if (first.getUTCFullYear() !== last.getUTCFullYear()) return `${start} – ${last.getUTCFullYear()}年${monthDay(last)}`
  return `${start} – ${first.getUTCMonth() === last.getUTCMonth() ? `${last.getUTCDate()}日` : monthDay(last)}`
}

function layoutBlocks(blocks) {
  const sorted = blocks.map(block => {
    const top = Math.min(position(block.startMinute), position(MINUTES_PER_DAY) - 44)
    const height = Math.max(44, position(block.endMinute) - top)
    return { ...block, key: `${block.kind}-${block.id}`, top, height, bottom: top + height }
  }).sort((first, second) => first.top - second.top || completedLast(first, second) || second.height - first.height)

  let group = []
  let laneEnds = []
  let groupEnd = 0
  const finishGroup = () => {
    const width = 100 / laneEnds.length
    group.forEach(block => {
      block.style = `top:${block.top}rpx;height:${block.height}rpx;left:calc(${block.lane * width}% + ${cardGap}rpx);width:calc(${width}% - ${cardGap * 2}rpx);${block.colorStyle}`
      block.showTime = !block.isPinned && block.height >= 70
      block.showStatus = block.height >= 100 && !!block.status
      if (block.isPinned) block.style += `;--deadline-pin:${position(block.startMinute) - block.top}rpx`
    })
    group = []
    laneEnds = []
    groupEnd = 0
  }

  for (const block of sorted) {
    if (group.length && block.top >= groupEnd) finishGroup()
    const freeLane = laneEnds.findIndex(end => end <= block.top)
    block.lane = freeLane < 0 ? laneEnds.length : freeLane
    laneEnds[block.lane] = block.bottom
    groupEnd = Math.max(groupEnd, block.bottom)
    group.push(block)
  }
  if (group.length) finishGroup()
  return sorted
}

function calendarColumns(keys, today, entries, projects, events, unavailableMonths = new Set()) {
  const recordsByDate = new Map()
  for (const entry of entries) {
    if (!recordsByDate.has(entry.date)) recordsByDate.set(entry.date, new Map())
    recordsByDate.get(entry.date).set(entry.project_id, entry)
  }
  return keys.map(key => {
    const date = readDate(key)
    const dayRecords = recordsByDate.get(key)
    const scheduled = []
    const unassigned = []
    const statusUnavailable = unavailableMonths.has(key.slice(0, 7)) && key <= today
    for (const project of projects) {
      if (!isPlannedOn(project, key, date, today)) continue
      const schedule = planVersionOn(project, key).schedule || {}
      const dayTime = project.day_times?.[key]
      const { timeMode, start_time: start, end_time: end, deadline } = planTimingOn(project, key)
      const record = dayRecords?.get(project.id)
      const state = checkinState(record, statusUnavailable ? CheckinState.UNAVAILABLE
        : key < today ? CheckinState.MISSED : CheckinState.PENDING)
      const customColor = schedule.mode === 'once' && colors.find(color => color.value === project.color?.toLowerCase())
      const recurring = schedule.mode && schedule.mode !== 'none'
      const item = { id: project.id, key: `scheduled-${project.id}`, kind: 'scheduled', itemKind: PlanItemKind.CHECKIN,
        timeMode, title: project.title, checkinState: state, checked: state === CheckinState.CHECKED_IN, status: checkinLabel(state),
        repeatLabel: project.today_only || schedule.mode === 'once' || (dayTime && !recurring) ? '仅当天'
          : recurring ? scheduleLabel(schedule) : '',
        emoji: project.emoji, color: project.color,
        ...(dayTime ? { dayDate: key } : {}),
        expired: !!project.today_only && project.today_only < today,
        colorStyle: calendarColorStyle(customColor?.value || projectTint(project.emoji, project.color)) }
      if (timeMode === PlanTimeMode.UNASSIGNED) {
        unassigned.push(item)
      } else if (timeMode === PlanTimeMode.DEADLINE) {
        const minute = timeMinute(deadline)
        scheduled.push({ ...item, isDeadline: true, isPinned: true, startMinute: minute, endMinute: minute, timeLabel: `${deadline} 截止` })
      } else if (timeMode === PlanTimeMode.RANGE) {
        scheduled.push({ ...item, startMinute: timeMinute(start), endMinute: timeMinute(end), timeLabel: `${start}–${end}` })
      } else {
        // 全天项目沿用日末布局，具体时间仍为空。
        scheduled.push({ ...item, isPinned: true, startMinute: MINUTES_PER_DAY, endMinute: MINUTES_PER_DAY, timeLabel: '全天' })
      }
    }
    const ownEvents = events.filter(event => event.date === key).map(event => ({
      ...event, kind: 'event', itemKind: PlanItemKind.EVENT, timeMode: PlanTimeMode.RANGE,
      colorStyle: calendarColorStyle(event.color), startMinute: timeMinute(event.start), endMinute: timeMinute(event.end),
      timeLabel: `${event.start}–${event.end}`
    }))
    const blocks = layoutBlocks([...scheduled, ...ownEvents])
    const timedLanes = blocks.reduce((count, block) => Math.max(count, block.lane + 1), 1)
    return { ...dayCell(key, today), blocks: blocks.sort(completedLast), unassigned: unassigned.sort(completedLast),
      minimumWidth: timedLanes * MIN_TIMED_LANE }
  })
}

module.exports = { HOUR_HEIGHT, TIMELINE_GUTTER, EMPTY_LANE_WIDTH, firstDate, lastDate, timeText, timeMinute, position,
  dragTimeRange, offsetDate, shiftAnchor, calendarPeriod, calendarColumns }
