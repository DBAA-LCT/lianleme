// 作者：DBAA-LCT｜排程表单回归测试
const assert = require('node:assert/strict')
const test = require('node:test')
const { buildSchedule } = require('../miniprogram/models/schedule-form')

test('weekly schedules include only selected weekdays in calendar order', () => {
  assert.ok(buildSchedule('weekly', { selectedDays: {} }).error)
  const { schedule } = buildSchedule('weekly', {
    selectedDays: { 7: true, 2: true, 3: false, 8: true }
  })
  assert.deepEqual(schedule, { mode: 'weekly', weekdays: [2, 7] })
})

test('cycle edits validate calendar dates and whole days from 1 to 365', () => {
  const form = { cycleStart: '2028-02-29', workDays: '1', restDays: '365' }
  assert.deepEqual(buildSchedule('cycle', form).schedule, {
    mode: 'cycle',
    start_date: form.cycleStart,
    work_days: 1,
    rest_days: 365
  })
  for (const invalid of ['0', '366', '1e2', '1.0', ' 2']) {
    assert.ok(buildSchedule('cycle', { ...form, workDays: invalid }).error)
  }
  assert.ok(buildSchedule('cycle', { ...form, cycleStart: '2027-02-29' }).error)
})
