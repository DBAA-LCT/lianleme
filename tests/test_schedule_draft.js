// 作者：DBAA-LCT｜不启动微信环境，直接验证排程草稿转换
const assert = require('node:assert/strict')
const test = require('node:test')
const {
  prepareArrangement,
  repeatModes
} = require('../miniprogram/pages/calendar-timeline/schedule-draft')

const draft = { date: '2026-12-12', title: ' 练了么 ', timeMode: 'allDay' }

test('a one-off arrangement keeps its date and has no recurring schedule', () => {
  const result = prepareArrangement({ ...draft, onlyToday: true })
  assert.equal(result.title, '练')
  assert.equal(result.anchor, draft.date)
  assert.equal(result.schedule, undefined)
})

test('a weekday arrangement created on Saturday opens the following Monday', () => {
  const repeatIndex = repeatModes.findIndex(mode => mode.id === 'weekdays')
  const result = prepareArrangement({ ...draft, repeatIndex })
  assert.equal(result.anchor, '2026-12-14')
  assert.equal(result.schedule.mode, 'weekdays')
})

test('invalid draft inputs return a validation error before any request', () => {
  for (const changes of [
    { repeatIndex: -1 },
    { source: 'existing' },
    { title: ' ' },
    { timeMode: 'range', start: '17:00', end: '12:00' }
  ]) {
    assert.ok(prepareArrangement({ ...draft, repeatIndex: 0, ...changes }).error)
  }
})
