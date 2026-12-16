// 作者：DBAA-LCT｜排程表单逻辑
const { validCalendarDate } = require('../utils/planner-calendar')

const validDays = value => /^\d{1,3}$/.test(value) && Number(value) >= 1 && Number(value) <= 365

function buildSchedule(mode, { selectedDays, cycleStart, workDays, restDays }) {
  const schedule = { mode }
  if (mode === 'weekly') {
    schedule.weekdays = [1, 2, 3, 4, 5, 6, 7].filter(day => selectedDays[day])
    if (!schedule.weekdays.length) return { error: '请至少选择一天' }
  }
  if (mode === 'cycle') {
    if (!validCalendarDate(cycleStart) || !validDays(workDays) || !validDays(restDays)) {
      return { error: '请选择开始日期并填写 1–365 天' }
    }
    Object.assign(schedule, {
      start_date: cycleStart,
      work_days: Number(workDays),
      rest_days: Number(restDays)
    })
  }
  return { schedule }
}

module.exports = { buildSchedule }
