// 作者：DBAA-LCT｜待办日历逻辑
function pad(value) { return String(value).padStart(2, '0') }

const BEIJING_OFFSET = 8 * 60 * 60 * 1000

function beijingDateParts(timestamp = Date.now()) {
  const value = new Date(timestamp + BEIJING_OFFSET).toISOString()
  return { year: Number(value.slice(0, 4)), month: Number(value.slice(5, 7)), day: Number(value.slice(8, 10)) }
}

function beijingTodayKey(timestamp = Date.now()) {
  const { year, month, day } = beijingDateParts(timestamp)
  return `${year}-${pad(month)}-${pad(day)}`
}

function beijingTimeText(value) {
  const timestamp = new Date(value).getTime()
  if (!Number.isFinite(timestamp)) return ''
  return new Date(timestamp + BEIJING_OFFSET).toISOString().slice(11, 16)
}

function checkinTimeRange(record) {
  const duration = record?.duration_seconds
  if (!(duration > 0) || record.skipped) return beijingTimeText(record?.created_at)
  const end = new Date(record.timed_ended_at || record.created_at).getTime()
  if (!Number.isFinite(end)) return ''
  const start = end - duration * 1000
  const startTime = beijingTimeText(start)
  const endTime = beijingTimeText(end)
  if (beijingTodayKey(start) !== beijingTodayKey(end)) {
    const { month, day } = beijingDateParts(start)
    return `${month}月${day}日 ${startTime}–${endTime}`
  }
  if (startTime === endTime) {
    const seconds = timestamp => new Date(timestamp + BEIJING_OFFSET).toISOString().slice(11, 19)
    return `${seconds(start)}–${seconds(end)}`
  }
  return `${startTime}–${endTime}`
}

function calendarState(year, month, entries, projectId, selectedDate) {
  const first = new Date(year, month - 1, 1)
  const daysInMonth = new Date(year, month, 0).getDate()
  const leading = first.getDay()
  const cellCount = Math.ceil((leading + daysInMonth) / 7) * 7
  const records = projectId ? entries.filter(entry => entry.project_id === projectId) : entries
  const byDate = {}
  records.forEach(entry => { byDate[entry.date] = entry })
  const today = beijingTodayKey()
  const cells = Array.from({ length: cellCount }, (_, index) => {
    const current = new Date(year, month - 1, index - leading + 1)
    const date = `${current.getFullYear()}-${pad(current.getMonth() + 1)}-${pad(current.getDate())}`
    const outMonth = current.getMonth() !== month - 1
    return { key: date, day: current.getDate(), date, outMonth, checked: !!byDate[date],
      isToday: date === today, isFuture: date > today }
  })
  return {
    cells,
    selectedEntry: byDate[selectedDate] || null,
    selectedLabel: `${Number(selectedDate.slice(5, 7))}月${Number(selectedDate.slice(8, 10))}日`,
    selectedFuture: selectedDate > today,
    activeDays: Object.keys(byDate).length
  }
}

module.exports = { pad, calendarState, beijingDateParts, beijingTodayKey, beijingTimeText, checkinTimeRange }
