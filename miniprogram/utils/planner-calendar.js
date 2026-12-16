// 作者：DBAA-LCT｜计划日历逻辑
const { beijingTodayKey } = require('./habit-calendar')

const dateKey = date => date.toISOString().slice(0, 10)
const readDate = key => new Date(key + 'T00:00:00Z')

function shiftDate(date, days) {
  const next = new Date(date)
  next.setUTCDate(next.getUTCDate() + days)
  return next
}

function mondayOf(date) {
  return shiftDate(date, -((date.getUTCDay() + 6) % 7))
}

function calendarDates(selectedDate) {
  const selected = readDate(selectedDate)
  const month = selected.getUTCMonth()
  const year = selected.getUTCFullYear()
  const first = new Date(Date.UTC(year, month, 1))
  const last = new Date(Date.UTC(year, month + 1, 0))
  const monthLength = Math.ceil(((first.getUTCDay() + 6) % 7 + last.getUTCDate()) / 7) * 7
  const keys = (start, length) => Array.from({ length }, (_, index) => dateKey(shiftDate(start, index)))
  return {
    week: keys(mondayOf(selected), 7),
    monthDays: keys(mondayOf(first), monthLength),
    monthLabel: year + '年' + (month + 1) + '月'
  }
}

function validCalendarDate(selectedDate) {
  if (!/^20\d{2}-\d{2}-\d{2}$/.test(selectedDate)) return false
  const selected = readDate(selectedDate)
  return Number.isFinite(selected.getTime()) && dateKey(selected) === selectedDate
}

const calendarNavigation = {
  shiftPeriod(event) {
    const delta = Number(event.currentTarget.dataset.delta)
    if ((delta !== -1 && delta !== 1) || !this.data.selectedDate) return
    const selected = readDate(this.data.selectedDate)
    if (this.data.calendarExpanded) {
      const first = new Date(Date.UTC(selected.getUTCFullYear(), selected.getUTCMonth() + delta, 1))
      const lastDay = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate()
      first.setUTCDate(Math.min(selected.getUTCDate(), lastDay))
      return this.selectDate(dateKey(first))
    }
    return this.selectDate(dateKey(shiftDate(selected, delta * 7)))
  },
  selectMonth(event) {
    const month = event.detail.value
    if (!/^20\d{2}-(0[1-9]|1[0-2])$/.test(month)) return
    const today = beijingTodayKey()
    return this.selectDate(month === today.slice(0, 7) ? today : month + '-01')
  },
}

module.exports = { readDate, calendarDates, validCalendarDate, calendarNavigation }
