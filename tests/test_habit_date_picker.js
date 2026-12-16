// 作者：DBAA-LCT｜日期选择器回归测试
const assert = require('node:assert/strict')
const test = require('node:test')
const { calendarState, beijingDateParts } = require('../miniprogram/utils/habit-calendar')
let definition
const previous = global.Component
global.Component = value => { definition = value }
require('../miniprogram/components/habit-date-picker/index')
global.Component = previous

function picker(year = 2026, month = 10, selectedDate = '2026-10-29') {
  const entries = [{ id: 'own', project_id: 'a', date: selectedDate }, { id: 'other-project', project_id: 'b', date: '2026-10-28' }]
  const value = { ...definition.methods, data: { ...JSON.parse(JSON.stringify(definition.data)),
    ...calendarState(year, month, entries, 'a', selectedDate), year, month, selectedDate, loading: false }, events: [],
    setData(patch) { Object.assign(this.data, patch) }, triggerEvent(name, detail) { this.events.push({ name, detail }) } }
  value.syncDays()
  return value
}
const event = date => ({ currentTarget: { dataset: { date } } })
const touch = (x, y, end = false) => ({ touches: end ? [] : [{ clientX: x, clientY: y, identifier: 1 }], changedTouches: [{ clientX: x, clientY: y, identifier: 1 }] })

test('the week contains the selected date, all seven weekdays and only this habit markers', () => {
  const value = picker()
  assert.equal(value.data.weekIndex, 4)
  assert.deepEqual(value.data.weekDays.map(day => day.weekday), ['日', '一', '二', '三', '四', '五', '六'])
  assert.deepEqual(value.data.weekDays.filter(day => day.checked).map(day => day.date), ['2026-10-29'])
  assert.equal(value.data.monthValue, '2026-10')
})

test('week browsing is bounded, does not change selected date, and full-month navigation emits one action', () => {
  const value = picker()
  value.shift(1)
  assert.equal(value.data.weekIndex, 4)
  value.shift(-1)
  assert.equal(value.data.weekIndex, 3)
  assert.equal(value.data.selectedDate, '2026-10-29')
  assert.deepEqual(value.events, [])
  value.toggleMonth(); value.shift(-1)
  assert.deepEqual(value.events, [{ name: 'monthshift', detail: { delta: -1 } }])
  value.data.year = 2000; value.data.month = 1
  value.shift(-1)
  assert.equal(value.events.length, 1)
})

test('date selection preserves current selection until parent updates and rejects future or unknown dates', () => {
  const value = picker()
  value.selectDay(event('2026-10-28'))
  assert.deepEqual(value.events, [{ name: 'datechange', detail: { date: '2026-10-28' } }])
  assert.equal(value.data.selectedDate, '2026-10-29')
  value.selectDay(event('2099-01-01'))
  assert.equal(value.events.length, 1)
  const future = picker(2099, 1, '2099-01-10')
  future.selectDay(event('2099-01-10'))
  assert.deepEqual(future.events, [])
  value.data.loading = true; value.selectDay(event('2026-10-27')); value.shift(-1); value.toggleMonth()
  assert.equal(value.events.length, 1)
  assert.equal(value.data.monthExpanded, false)
})

test('month picker validates values, ignores the current month, and loading blocks duplicate requests', () => {
  const value = picker()
  value.pickMonth({ detail: { value: '2026-10' } })
  value.pickMonth({ detail: { value: '2026-13' } })
  value.pickMonth({ detail: { value: '1999-12' } })
  assert.deepEqual(value.events, [])
  value.pickMonth({ detail: { value: '2025-12' } })
  assert.deepEqual(value.events, [{ name: 'monthchange', detail: { year: 2025, month: 12 } }])
  value.data.loading = true
  value.pickMonth({ detail: { value: '2025-11' } }); value.today(); value.retry()
  assert.equal(value.events.length, 1)
})

test('swiping dates stays inside the calendar, rejects vertical scroll and suppresses a release tap', () => {
  const value = picker()
  value.showWeek(2)
  value.touchStart(touch(200, 200)); value.touchMove(touch(120, 204)); value.touchEnd(touch(120, 204, true))
  assert.equal(value.data.weekIndex, 3)
  value.selectDay(event('2026-10-21'))
  assert.deepEqual(value.events, [])
  value.touchStart(touch(200, 200)); value.touchMove(touch(200, 230)); value.touchEnd(touch(100, 240, true))
  assert.equal(value.data.weekIndex, 3)
  value.touchStart(touch(200, 200)); value.touchCancel(); value.touchEnd(touch(100, 200, true))
  assert.equal(value.data.weekIndex, 3)
  value.touchStart(touch(200, 200)); value.touchMove({ touches: [{ identifier: 1 }, { identifier: 2 }] }); value.touchEnd(touch(100, 200, true))
  assert.equal(value.data.weekIndex, 3)
})

test('returning to today also restores its week when it was already selected', () => {
  const now = beijingDateParts()
  const date = `${now.year}-${String(now.month).padStart(2, '0')}-${String(now.day).padStart(2, '0')}`
  const value = picker(now.year, now.month, date)
  const selectedWeek = value.data.weekIndex
  value.showWeek(value.data.weekCount - 1)
  value.today()
  assert.equal(value.data.weekIndex, selectedWeek)
  assert.deepEqual(value.events, [{ name: 'today', detail: undefined }])
})

test('month lengths include leap day and rebuilding dates resets the visible week to the selection', () => {
  const value = picker(2024, 2, '2024-02-29')
  assert.ok(value.data.weekDays.some(day => day.date === '2024-02-29'))
  value.showWeek(0)
  definition.observers['cells, selectedDate, year, month'].call(value)
  assert.ok(value.data.weekDays.some(day => day.date === '2024-02-29'))
  assert.equal(picker(2026, 2, '2026-02-01').data.weekCount, 4)
})
