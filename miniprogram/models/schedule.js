// 作者：DBAA-LCT｜周期排程逻辑
const { beijingTodayKey } = require('../utils/habit-calendar')
const { PlanTimeMode } = require('./plan-item')
const weekdays = ['周一', '周二', '周三', '周四', '周五', '周六', '周日']
const scheduleModes = [
  { id: 'daily', label: '每天' },
  { id: 'weekdays', label: '周一至周五' },
  { id: 'cycle', label: '上 X 休 X' },
  { id: 'weekly', label: '每周' },
  { id: 'once', label: '仅今天' }
]

function scheduleLabel(schedule) {
  if (schedule?.mode === 'once')
    return schedule.start_date < beijingTodayKey() ? '仅今天（已结束）' : '仅今天'
  if (schedule?.mode === 'weekly') return schedule.weekdays.map(day => weekdays[day - 1]).join('、')
  if (schedule?.mode === 'cycle') return '上 ' + schedule.work_days + ' 休 ' + schedule.rest_days
  return schedule?.mode === 'weekdays' ? '周一至周五' : '每天'
}

function planVersionOn(project, dateKey) {
  if (!project.history?.length) return project
  let version = null
  for (const item of project.history) {
    if (
      item.effective_date <= dateKey &&
      (!version || item.effective_date >= version.effective_date)
    )
      version = item
  }
  return version || { included: false }
}

function isPlannedOn(
  project,
  dateKey,
  date = new Date(dateKey + 'T00:00:00Z'),
  today = beijingTodayKey()
) {
  // 服务端日期窗口内以确认结果为准，历史、草稿和旧版响应仍可独立计算。
  const confirmed = project.upcoming?.[dateKey]
  if (confirmed === null) return false
  if (confirmed && typeof confirmed === 'object' && !Array.isArray(confirmed)) return true
  if (project.today_only && dateKey !== project.today_only) return false
  if (project.created_date && dateKey < project.created_date) return false
  const version = planVersionOn(project, dateKey)
  if (project.history?.length ? version.hidden : project.hidden && dateKey >= today) return false
  const publicDefault = dateKey >= today && project.visibility === 'public'
  if (!publicDefault && dateKey >= today && project.is_project_member === false) return false
  if (project.excluded_dates?.includes(dateKey)) return false
  if (project.included_dates?.includes(dateKey)) return true
  if (publicDefault && project.included === false) return false
  if (
    !publicDefault &&
    version.included === false &&
    (dateKey < today || project.is_project_member !== true)
  )
    return false
  const schedule = version.schedule
  if (schedule?.mode === 'once') return dateKey === schedule.start_date
  const weekday = date.getUTCDay() || 7
  if (schedule?.mode === 'weekdays') return weekday <= 5
  if (schedule?.mode === 'weekly') return schedule.weekdays.includes(weekday)
  if (schedule?.mode === 'cycle') {
    const elapsed = (date.getTime() - Date.parse(schedule.start_date + 'T00:00:00Z')) / 86400000
    return elapsed >= 0 && elapsed % (schedule.work_days + schedule.rest_days) < schedule.work_days
  }
  return true
}

function planTimeOn(project, dateKey) {
  const confirmed = project.upcoming?.[dateKey]
  if (confirmed && typeof confirmed === 'object' && !Array.isArray(confirmed)) return confirmed
  return project.day_times?.[dateKey] || planVersionOn(project, dateKey).schedule || {}
}

function planTimingOn(project, dateKey) {
  const schedule = planVersionOn(project, dateKey).schedule || {}
  const time = planTimeOn(project, dateKey)
  const arranged =
    project.upcoming?.[dateKey] ||
    (schedule.mode && schedule.mode !== 'none') ||
    project.today_only ||
    project.day_times?.[dateKey] ||
    project.included_dates?.includes(dateKey)
  const timeMode = time.deadline
    ? PlanTimeMode.DEADLINE
    : time.start_time && time.end_time
      ? PlanTimeMode.RANGE
      : arranged
        ? PlanTimeMode.ALL_DAY
        : PlanTimeMode.UNASSIGNED
  return { ...time, timeMode }
}

module.exports = {
  weekdays,
  scheduleModes,
  scheduleLabel,
  planVersionOn,
  isPlannedOn,
  planTimeOn,
  planTimingOn
}
