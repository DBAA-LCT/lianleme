// 作者：DBAA-LCT｜时钟表盘当日计划逻辑
const { getPlanProjects, getPlanEvents } = require('../../api/schedule')
const { getMonthlyRecords } = require('../../api/checkins')
const { calendarColumns } = require('../calendar-timeline/layout')
const { PlanTimeMode, CheckinState, isCheckinResolved } = require('../../models/plan-item')

function planRow(date, block) {
  const unassigned = block.timeMode === PlanTimeMode.UNASSIGNED
  const allDay = block.timeMode === PlanTimeMode.ALL_DAY
  return {
    id: `timeline-${block.kind}-${block.id}`,
    timelineId: block.id,
    timelineKind: unassigned ? 'unassigned' : block.kind,
    dayDate: block.dayDate || '',
    date,
    title: block.title,
    emoji: block.emoji,
    itemKind: block.itemKind,
    timeMode: block.timeMode,
    checkinState: block.checkinState || '',
    pending: block.checkinState === CheckinState.PENDING,
    resolved: isCheckinResolved(block.checkinState),
    status: block.status || '',
    repeatLabel: block.repeatLabel || '',
    checked: !!block.checked,
    start: allDay || unassigned ? null : block.startMinute,
    end: block.timeMode === PlanTimeMode.RANGE ? block.endMinute : null,
    color: block.colorStyle?.match(/--event-color:(#[0-9a-f]{6})/i)?.[1] || '#a7daff',
    timeLabel: unassigned ? '未安排' : allDay ? '全天' : block.timeLabel
  }
}

async function readPlanDay(app, date, today) {
  const { id } = await app.getProfile()
  // 打卡记录决定当天哪些待办已经打过卡或跳过；读不到时状态显示为「暂不可用」，而不是一律当成待打卡。
  const month = date.slice(0, 7)
  const [projects, events, checkins] = await Promise.allSettled([
    getPlanProjects({ includeExpired: true }),
    getPlanEvents(id, date, date),
    getMonthlyRecords(month)
  ])
  const [column] = calendarColumns([date], today, checkins.value || [], projects.value || [],
    events.value || events.reason?.legacyEvents || [], new Set(checkins.status === 'rejected' ? [month] : []))
  return {
    rows: [...column.blocks, ...column.unassigned].map(block => planRow(date, block)),
    partial: projects.status === 'rejected' || events.status === 'rejected' || checkins.status === 'rejected'
  }
}

module.exports = { readPlanDay }
