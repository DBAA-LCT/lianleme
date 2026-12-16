// 作者：DBAA-LCT｜计划条目逻辑
const PlanItemKind = Object.freeze({ CHECKIN: 'checkin', EVENT: 'event' })
const PlanTimeMode = Object.freeze({
  UNASSIGNED: 'unassigned',
  ALL_DAY: 'allDay',
  RANGE: 'range',
  DEADLINE: 'deadline'
})
const planTimeOptions = Object.freeze([
  { id: PlanTimeMode.ALL_DAY, label: '全天' },
  { id: PlanTimeMode.RANGE, label: '时段' },
  { id: PlanTimeMode.DEADLINE, label: '截止' }
])
const CheckinState = Object.freeze({
  PENDING: 'pending',
  CHECKED_IN: 'checkedIn',
  SKIPPED: 'skipped',
  MISSED: 'missed',
  UNAVAILABLE: 'unavailable'
})

const checkinLabels = {
  [CheckinState.PENDING]: '待打卡',
  [CheckinState.CHECKED_IN]: '已打卡',
  [CheckinState.SKIPPED]: '已跳过',
  [CheckinState.MISSED]: '未打卡',
  [CheckinState.UNAVAILABLE]: '打卡状态暂不可用'
}

function checkinState(record, missing = CheckinState.PENDING) {
  if (!record) return missing
  return record.skipped ? CheckinState.SKIPPED : CheckinState.CHECKED_IN
}

function todayCheckinState(item) {
  // 较早的 /projects 响应可能只有 checked_today。保留这类已打卡记录。
  return item.checked_today
    ? checkinState(item.my_checkin, CheckinState.CHECKED_IN)
    : CheckinState.PENDING
}

const checkinLabel = state => checkinLabels[state] || ''
const isCheckinResolved = state =>
  state === CheckinState.CHECKED_IN || state === CheckinState.SKIPPED

function planTimePayload(mode, start, end, deadline) {
  if (mode === PlanTimeMode.ALL_DAY) return { start_time: null, end_time: null }
  if (mode === PlanTimeMode.DEADLINE && deadline) return { deadline }
  if (mode === PlanTimeMode.RANGE && start && end && start < end)
    return { start_time: start, end_time: end }
  return null
}

function planTimeLabel({ timeMode, start_time: start, end_time: end, deadline }) {
  if (timeMode === PlanTimeMode.DEADLINE) return `${deadline} 截止`
  if (timeMode === PlanTimeMode.RANGE) return `${start}–${end}`
  return timeMode === PlanTimeMode.ALL_DAY ? '全天' : '未安排'
}

module.exports = {
  PlanItemKind,
  PlanTimeMode,
  planTimeOptions,
  planTimePayload,
  planTimeLabel,
  CheckinState,
  checkinState,
  todayCheckinState,
  checkinLabel,
  isCheckinResolved
}
