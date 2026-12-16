// 作者：DBAA-LCT｜待办详情指标逻辑
const { beijingDateParts } = require('../../utils/habit-calendar')

function stepMetrics(habit, now) {
  const daily = habit.daily_steps || {}
  if (!habit.step_goal && !Object.keys(daily).length) return null
  const today = new Date(now + 8 * 3600000).toISOString().slice(0, 10)
  const days = Array.from({ length: 7 }, (_, index) => {
    const date = dateKey(Date.parse(today + 'T00:00:00Z') - (6 - index) * 86400000)
    return { date, label: index === 6 ? '今天' : date.slice(5).replace('-', '/'), steps: daily[date] ?? null }
  })
  const peak = Math.max(1, ...days.map(day => day.steps || 0))
  const values = Object.keys(daily).filter(date => date.slice(0, 7) === today.slice(0, 7) && date <= today)
    .map(date => daily[date])
  const total = values.reduce((sum, steps) => sum + steps, 0)
  return {
    days: days.map(day => ({ ...day, height: day.steps ? Math.max(2, day.steps / peak * 100) : 0,
      reached: !!habit.step_goal && day.steps >= habit.step_goal })),
    average: values.length ? Math.round(total / values.length) : '—',
    best: values.length ? Math.max(...values) : '—',
    count: values.length, km: values.length ? (total * 0.0007).toFixed(2) : null,
    achieved: habit.step_goal ? values.filter(value => value >= habit.step_goal).length : 0
  }
}

function habitMetrics(habit, now = Date.now()) {
  const skipped = habit.skipped_days ?? 0
  const monthSkipped = habit.month_skipped_days ?? 0
  const completed = habit.completed_days ?? Math.max(0, (habit.total_days || 0) - skipped)
  const monthCompleted = habit.month_completed_days ?? Math.max(0, (habit.month_days || 0) - monthSkipped)
  return { ...habit, stepStats: stepMetrics(habit, now), completed_days: completed, skipped_days: skipped,
    month_completed_days: monthCompleted, month_skipped_days: monthSkipped,
    completion_progress: Math.min(100, Math.round(monthCompleted / beijingDateParts(now).day * 100)) }
}

function durationLabel(seconds) {
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor(seconds / 60) % 60
  return hours ? hours + ' 小时' + (minutes ? ' ' + minutes + ' 分钟' : '')
    : minutes ? minutes + ' 分钟' : seconds + ' 秒'
}

function timeChartScale(values) {
  const maximum = Math.max(...values)
  const unit = maximum >= 3600 ? 3600 : maximum >= 60 ? 60 : 1
  const step = Math.max(unit, Math.ceil(maximum / (2 * unit)) * unit)
  return {
    total: durationLabel(values.reduce((sum, seconds) => sum + seconds, 0)),
    ticks: [2 * step, step, 0].map(seconds => seconds / unit + (unit === 3600 ? 'h' : unit === 60 ? 'm' : 's')),
    bars: values.map(seconds => ({ height: seconds / (2 * step) * 100, label: durationLabel(seconds) }))
  }
}

function monthlyTimeChart(durations, year) {
  const values = Array.from({ length: 12 }, (_, index) =>
    durations?.[year + '-' + String(index + 1).padStart(2, '0')] || 0)
  const { total, ticks, bars } = timeChartScale(values)
  return { total, ticks, months: bars.map((bar, index) => ({ ...bar, key: index + 1, month: index + 1 })) }
}

const WEEK_MS = 7 * 86400000
const dateKey = timestamp => new Date(timestamp).toISOString().slice(0, 10)

function timeWeeks(day) {
  const year = Number(day.slice(0, 4))
  const month = Number(day.slice(5, 7))
  const startOfPreviousMonth = new Date(Date.UTC(year, month - 2, 1))
  const start = startOfPreviousMonth.getTime() - (startOfPreviousMonth.getUTCDay() + 6) % 7 * 86400000
  const end = Date.UTC(year, month, 1)
  const count = Math.ceil((end - start) / WEEK_MS)
  return Array.from({ length: count }, (_, index) => {
    const monday = start + index * WEEK_MS
    return {
      start: dateKey(Math.max(monday, startOfPreviousMonth.getTime())),
      end: dateKey(Math.min(monday + WEEK_MS, end) - 86400000)
    }
  })
}

function weeklyTimeChart(entries, weeks, projectId) {
  const values = weeks.map(() => 0)
  for (const entry of entries) {
    if (entry.project_id === projectId && !entry.skipped && entry.duration_seconds > 0) {
      const index = weeks.findIndex(week => week.start <= entry.date && entry.date <= week.end)
      if (index >= 0) values[index] += entry.duration_seconds
    }
  }
  const { total, ticks, bars } = timeChartScale(values)
  return { total, ticks, bars: bars.map((bar, index) => {
    const { start, end } = weeks[index]
    const shortDate = day => Number(day.slice(5, 7)) + '/' + Number(day.slice(8))
    const heading = shortDate(start)
    return { ...bar, key: start, heading, detail: start === end ? heading : heading + '–' + shortDate(end) }
  }) }
}

module.exports = { habitMetrics, monthlyTimeChart, timeWeeks, weeklyTimeChart }
