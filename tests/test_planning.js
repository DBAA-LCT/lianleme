// 作者：DBAA-LCT｜计划管理回归测试
// 这些用例覆盖分享、组队、话题等社交能力：测试期间打开社交开关，个人模式用例见 test_personal_mode.js。
require('../miniprogram/config').SOCIAL_ENABLED = true
const assert = require('node:assert/strict')
const test = require('node:test')
const apiPath = require.resolve('../miniprogram/api/request')
const api = { errorToast() {}, request() { assert.fail('Unexpected API request') } }
require.cache[apiPath] = { id: apiPath, filename: apiPath, loaded: true, exports: api }
const app = { ensureLogin: async () => {}, globalData: {} }
global.getApp = () => app
let definition
global.Page = page => { definition = page }
require('../miniprogram/pages/calendar/calendar')
const statistics = definition
require('../miniprogram/pages-projects/plan-manager/index')
const manager = definition
require('../miniprogram/pages-projects/plan-schedule/index')
const scheduleDetail = definition
require('../miniprogram/pages/calendar-timeline/index')
const agenda = definition
require('../miniprogram/pages/calendar-timeline/timeline')
const calendar = definition
require('../miniprogram/pages-history/habit-detail/habit-detail')
const habitDetail = definition
const { isPlannedOn } = require('../miniprogram/models/schedule')
const { beijingTodayKey } = require('../miniprogram/utils/habit-calendar')
const { getPlanEvents } = require('../miniprogram/api/schedule')
const { calendarColumns, calendarPeriod, dragTimeRange, TIMELINE_GUTTER, EMPTY_LANE_WIDTH } = require('../miniprogram/pages/calendar-timeline/layout')

function page(definition, data = {}) {
  return { ...definition, data: { ...definition.data, ...data }, setData(patch, callback) {
    Object.assign(this.data, patch)
    callback?.()
  } }
}
const event = (id, action) => ({ currentTarget: { dataset: { id, action } } })
const shiftEvent = delta => ({ currentTarget: { dataset: { delta } } })
const shift = (key, days) => new Date(Date.parse(key + 'T00:00:00Z') + days * 86400000).toISOString().slice(0, 10)

test('queued project writes expire with their session and later writes still run', async t => {
  const { excludePlanToday, editSchedule, includePlanToday } = require('../miniprogram/api/schedule')
  const request = t.mock.method(api, 'request', async path => path)
  t.after(() => { delete app.sessionVersion })
  app.sessionVersion = 1
  const old = [excludePlanToday('old'), editSchedule('old', { mode: 'daily' })]
  app.sessionVersion = 2
  const current = includePlanToday('new')
  await Promise.all(old.map(write => assert.rejects(write, /登录已失效/)))
  assert.equal(await current, '/me/plan/projects/new/include-today')
  assert.equal(request.mock.callCount(), 1)
})

test('the detail settings store and clear a personal duration goal without changing schedule times', async t => {
  const project = { id: 'learning', schedule: { start_time: '18:00', end_time: '19:00' } }
  const detail = page(scheduleDetail, { project })
  detail.projectId = project.id
  const writes = []
  t.mock.method(api, 'request', async (path, method, payload) => {
    writes.push([path, method, payload])
    return { duration_goal_minutes: payload.minutes }
  })
  const open = () => detail.openSheet({ currentTarget: { dataset: { sheet: 'duration-goal' } } })
  open()
  assert.equal(detail.data.durationGoalDraft, '')
  detail.setDurationGoal({ detail: { value: '120' } })
  await detail.saveDurationGoal()
  assert.equal(detail.data.durationGoalLabel, '2 小时')
  assert.equal(detail.data.sheet, '')
  open()
  assert.equal(detail.data.durationGoalDraft, '120')
  detail.setDurationGoal({ detail: { value: '' } })
  await detail.saveDurationGoal()
  assert.equal(detail.data.durationGoalLabel, '')
  assert.deepEqual(detail.data.project.schedule, project.schedule)
  assert.deepEqual(writes, [
    ['/projects/learning/my-duration-goal', 'PUT', { minutes: 120 }],
    ['/projects/learning/my-duration-goal', 'PUT', { minutes: null }]
  ])
})

test('only the agenda loads cross-date duration goals and saves hours separately from the schedule', async t => {
  const path = '/me/plan/duration-goals'
  const project = { id: 'learning', title: '学了么', is_project_member: true }
  let saved
  let loads = 0
  t.mock.method(api, 'request', async (url, method, data) => {
    if (method === 'PUT') {
      assert.deepEqual(data, { project_id: 'learning', start_date: '2026-12-01', end_date: '2026-12-31', target_minutes: 6000 })
      saved = { id: url.slice(path.length + 1), ...data, title: project.title, completed_seconds: 90000 }
      return saved
    }
    assert.equal(url, path)
    loads++
    return saved ? [saved] : []
  })
  const timeline = page(calendar)
  await timeline.loadRangeGoals()
  assert.equal(loads, 0)
  const list = page(agenda, { today: '2026-12-01', readyForProjects: true })
  list.projects = [project, { id: 'one-day', today_only: '2026-12-01' }]
  await list.loadRangeGoals()
  list.openRangeGoal(event())
  assert.deepEqual(list.data.rangeGoalProjects.map(item => item.id), ['', 'learning'])
  const edit = (field, value) => list.editRangeGoal({ currentTarget: { dataset: { field } }, detail: { value } })
  edit('projectIndex', '1')
  edit('end', '2026-12-31')
  edit('hours', '100')
  await list.saveRangeGoal()
  assert.equal(list.data.rangeGoalDraft, null)
  assert.equal(loads, 2)
  assert.deepEqual(list.data.rangeGoals, [{ ...saved, elapsedLabel: '25 小时', targetLabel: '100 小时', percent: 25 }])
  list.openRangeGoal(event(saved.id))
  assert.equal(list.data.rangeGoalDraft.hours, '100')
})

test('one-tap schedule reminders use banked credits and reuse an accepted grant after a failed save', async t => {
  const date = beijingTodayKey()
  const storage = new Map()
  const messages = []
  let authorizations = 0
  let quota = 2
  const writes = []
  const previousWx = global.wx
  const previousUser = app.globalData.user
  app.globalData.user = { id: 'alice' }
  global.wx = {
    showModal: ({ success }) => success({ confirm: true }),
    requestSubscribeMessage: ({ tmplIds, success }) => {
      assert.deepEqual(tmplIds, ['plan-template'])
      authorizations++
      success({ 'plan-template': 'accept' })
    },
    showToast: ({ title }) => messages.push(title),
    getStorageSync: key => storage.get(key),
    setStorageSync: (key, value) => storage.set(key, value),
    removeStorageSync: key => storage.delete(key)
  }
  t.after(() => { global.wx = previousWx; app.globalData.user = previousUser })
  t.mock.method(api, 'request', async (path, method, body) => {
    if (!method) {
      assert.equal(path, '/me/plan/deadline-reminders?date=' + date)
      return { enabled: true, user_id: 'alice', template_id: 'plan-template', pending: 2, quota, capacity: 20 }
    }
    assert.equal(path, '/me/plan/deadline-reminders')
    writes.push(body)
    if (writes.length === 2) throw new Error('offline')
    return quota ? { booked: 2, pending: 0 } : { booked: 1, pending: 1 }
  })
  const p = page(agenda, { today: date, readyForProjects: true })
  const tap = { currentTarget: { dataset: { date } } }
  await p.subscribePlanDeadlineReminders(tap)
  assert.deepEqual(writes[0], { date })
  assert.equal(authorizations, 0)
  quota = 0
  await p.subscribePlanDeadlineReminders(tap)
  await p.subscribePlanDeadlineReminders(tap)
  assert.equal(authorizations, 1)
  assert.deepEqual(writes[1], writes[2])
  assert.equal(storage.size, 0)
  assert.equal(messages.at(-1), '已排 1 条，还有 1 条待订阅')
})

test('timeline drag selects both directions and preserves the duration of a moved event', () => {
  assert.deepEqual(dragTimeRange(617, 32), { start: 615, end: 660 })
  assert.deepEqual(dragTimeRange(617, -32), { start: 585, end: 630 })
  assert.deepEqual(dragTimeRange(1427, 60), { start: 1425, end: 1439 })
  const eventRange = { start: 600, end: 645 }
  assert.deepEqual(dragTimeRange(615, 23, eventRange), { start: 630, end: 675 })
  assert.deepEqual(dragTimeRange(615, -1000, eventRange), { start: 0, end: 45 })
  assert.deepEqual(dragTimeRange(615, 60, eventRange, 'start'), { start: 630, end: 645 })
  assert.deepEqual(dragTimeRange(615, -60, eventRange, 'end'), { start: 600, end: 615 })
  assert.deepEqual(dragTimeRange(615, 1000, eventRange, 'end'), { start: 600, end: 1439 })
})

test('long-pressing the timeline prefills a check-in project range or moves a legacy event', async t => {
  const date = beijingTodayKey()
  const p = page(calendar, { readyForEvents: true, readyForProjects: true })
  const scroll = { scrollEnabled: true }
  const query = { select: () => query, boundingClientRect: () => query, node: () => query,
    exec: callback => callback([{ top: -500 }, { height: 60 }, { node: scroll }]) }
  p.createSelectorQuery = () => query
  const press = (y, dataset) => ({ touches: [{ clientY: y }], currentTarget: { dataset } })
  p.startTimelineDrag(press(100, { date, lane: 'empty' }))
  assert.equal(scroll.scrollEnabled, false)
  p.moveTimelineDrag({ touches: [{ clientY: 65 }] })
  assert.equal(p.data.dragPreview.label, '09:15–10:15')
  assert.equal(p.data.dragPreview.lane, 'empty')
  p.endTimelineDrag({ changedTouches: [{ clientY: 65 }] })
  assert.equal(scroll.scrollEnabled, true)
  assert.deepEqual([p.data.modalOpen.date, p.data.modalOpen.start, p.data.modalOpen.end], [date, '09:15', '10:15'])
  assert.equal(p.data.modalOpen.onlyToday, true)

  p.closeDraft()
  p.events = [{ id: 'sample', date, start: '10:00', end: '10:45' }]
  const save = t.mock.method(api, 'request', async (_path, _method, body) => ({ ...body, id: 'sample' }))
  p.period = calendarPeriod(date, date, 'day')
  p.entries = []
  p.projects = []
  p.setData({ anchor: date, view: 'day', today: date })
  p.startTimelineDrag(press(106, { date, id: 'sample', kind: 'event' }))
  await p.endTimelineDrag({ changedTouches: [{ clientY: 136 }] })
  assert.equal(save.mock.callCount(), 1)
  assert.deepEqual([p.events[0].start, p.events[0].end], ['10:30', '11:15'])

  p.startTimelineDrag(press(100, { date }))
  p.cancelTimelineDrag()
  p.endTimelineDrag({ changedTouches: [{ clientY: 150 }] })
  assert.equal(p.data.modalOpen, null)
  assert.equal(p.data.dragPreview, null)
})

test('dropping a planned project on the unassigned group clears its time after confirmation', async t => {
  const date = beijingTodayKey()
  const project = { id: 'run', title: '跑步', schedule: { mode: 'daily', start_time: '08:00', end_time: '09:00' } }
  const p = page(calendar, { anchor: date, today: date, loading: false })
  p.visible = true
  p.columns = calendarColumns([date], date, [], [project], [])
  const scroll = { scrollEnabled: true }
  const query = { select: () => query, boundingClientRect: () => query, node: () => query,
    exec: callback => callback([{ left: 0, right: 360, top: 240, bottom: 600 }, { height: 32 },
      { left: 40, right: 430, top: -420, bottom: 1020 }, { height: 60 }, { node: scroll }, null,
      { left: 160, right: 300, top: 200, bottom: 240 }]) }
  p.createSelectorQuery = () => query
  const modal = t.mock.fn()
  const previousWx = global.wx
  global.wx = { showModal: modal }
  t.after(() => { global.wx = previousWx })
  const save = t.mock.method(api, 'request', async () => ({ schedule: { mode: 'daily' } }))
  const reload = t.mock.method(p, 'loadRange', async () => {})
  const touch = (clientX, clientY) => ({ clientX, clientY })
  const start = () => p.startTimelineDrag({ touches: [touch(70, 380)], currentTarget: { dataset: { date, id: 'run', kind: 'scheduled' } } })
  const end = (x, y) => p.endTimelineDrag({ changedTouches: [touch(x, y)] })

  start()
  p.moveTimelineDrag({ touches: [touch(190, 220)] })
  assert.equal(p.data.projectDrag.overTarget, true)
  end(100, 220)
  assert.equal(modal.mock.callCount(), 0)
  assert.equal(scroll.scrollEnabled, true)

  start()
  end(190, 220)
  await modal.mock.calls[0].arguments[0].success({ confirm: false })
  assert.equal(save.mock.callCount(), 0)
  assert.equal(p.data.trayOpen, false)

  start()
  end(190, 220)
  await modal.mock.calls[1].arguments[0].success({ confirm: true })
  assert.deepEqual(save.mock.calls[0].arguments.slice(0, 3), [
    '/me/plan/projects/run/schedule/time', 'PATCH', { start_time: null, end_time: null }
  ])
  assert.equal(reload.mock.callCount(), 1)
  assert.equal(p.data.trayOpen, true)
  assert.equal(p.data.projectDrag, null)
})

test('dragging a scheduled project moves the whole range or adjusts one edge', async t => {
  const date = beijingTodayKey()
  const p = page(calendar, { anchor: date, today: date, loading: false })
  p.visible = true
  p.columns = calendarColumns([date], date, [], [{ id: 'run', title: '跑步',
    schedule: { mode: 'daily', start_time: '08:00', end_time: '09:00' } }], [])
  const scroll = { scrollEnabled: true }
  const query = { select: () => query, boundingClientRect: () => query, node: () => query,
    exec: callback => callback([{ left: 0, right: 360, top: 240, bottom: 600 }, { height: 32 },
      { left: 40, right: 430, top: -100, bottom: 1340 }, { height: 60 }, { node: scroll }]) }
  p.createSelectorQuery = () => query
  const reload = t.mock.method(p, 'loadRange', async () => {})
  const save = t.mock.method(api, 'request', async () => ({}))
  const touch = clientY => ({ clientX: 220, clientY })
  const start = edge => p.startTimelineDrag({ touches: [touch(390)], currentTarget: { dataset: { date, id: 'run', kind: 'scheduled', edge } } })
  const end = y => p.endTimelineDrag({ changedTouches: [touch(y)] })
  start()
  await end(390)
  assert.equal(save.mock.callCount(), 0)
  start()
  p.moveTimelineDrag({ touches: [touch(420)] })
  assert.equal(p.data.dragPreview.label, '08:30–09:30')
  await end(420)
  start('start')
  await end(360)
  start('end')
  await end(405)
  assert.deepEqual(save.mock.calls.map(call => call.arguments[2]), [
    { start_time: '08:30', end_time: '09:30' },
    { start_time: '07:30', end_time: '09:00' },
    { start_time: '08:00', end_time: '09:15' }
  ])
  assert.equal(reload.mock.callCount(), 3)
  assert.equal(scroll.scrollEnabled, true)
})

test('dropping a tray project onto the timeline saves the previewed hour', async t => {
  const date = beijingTodayKey()
  const p = page(calendar, { anchor: date, today: date, loading: false, trayOpen: true })
  p.visible = true
  p.columns = calendarColumns([date], date, [], [{ id: 'reading', title: '阅读' }], [])
  const scroll = { scrollEnabled: true }
  const tray = { scrollEnabled: true }
  const query = { select: () => query, boundingClientRect: () => query, node: () => query,
    exec: callback => callback([{ left: 0, right: 360, top: 220, bottom: 600 }, { height: 32 },
      { left: 40, right: 430, top: -420, bottom: 1020 }, { height: 60 }, { node: scroll }, { node: tray }]) }
  p.createSelectorQuery = () => query
  const reload = t.mock.method(p, 'loadRange', async () => {})
  const save = t.mock.method(api, 'request', async () => ({}))
  const touch = (clientX, clientY) => ({ clientX, clientY })
  const start = () => p.startTimelineDrag({ touches: [touch(90, 190)], currentTarget: {
    dataset: { date, id: 'reading', kind: 'unassigned' }
  } })
  const end = (x, y) => p.endTimelineDrag({ changedTouches: [touch(x, y)] })
  start()
  assert.equal(tray.scrollEnabled, false)
  assert.equal(scroll.scrollEnabled, false)
  p.moveTimelineDrag({ touches: [touch(120, 295)] })
  assert.equal(p.data.dragPreview.label, '11:45–12:45')
  await end(120, 225)
  assert.equal(save.mock.callCount(), 0)
  assert.equal(tray.scrollEnabled, true)
  assert.equal(scroll.scrollEnabled, true)
  start()
  await end(120, 295)
  assert.deepEqual(save.mock.calls[0].arguments.slice(0, 3), [
    '/me/plan/projects/reading/schedule/time', 'PATCH', { start_time: '11:45', end_time: '12:45' }
  ])
  assert.equal(reload.mock.callCount(), 1)
  assert.equal(p.data.trayOpen, true)
  assert.equal(p.data.dragPreview, null)
})

test('editing repetition and time sends one write and keeps the draft after failure', async t => {
  const p = page(calendar, { today: beijingTodayKey(), modalOpen: {
    projectId: 'read', repeatIndex: 1, originalRepeatIndex: 0,
    timeMode: 'range', start: '08:00', end: '09:00', dayDate: '2026-12-20'
  } })
  p.visible = true
  const save = t.mock.method(api, 'request', async () => { throw Error('offline') })
  const toast = t.mock.method(api, 'errorToast', () => {})
  await p.saveDraftProjectTime()
  assert.equal(save.mock.callCount(), 1)
  assert.deepEqual(save.mock.calls[0].arguments.slice(0, 3), [
    '/me/plan/projects/read/schedule/edit', 'PUT',
    { schedule: { mode: 'weekdays' }, time: { start_time: '08:00', end_time: '09:00' }, day_date: '2026-12-20' }
  ])
  assert.equal(toast.mock.callCount(), 1)
  assert.equal(p.data.modalOpen.projectId, 'read')
  assert.equal(p.data.savingEvent, false)
})

test('the timeline edits a project time in place and still links to its details', async t => {
  const date = beijingTodayKey()
  const p = page(calendar, { anchor: date, today: date, loading: false })
  p.visible = true
  p.columns = calendarColumns([date], date, [], [{ id: 'reading', title: '阅读', emoji: '📚', color: '#C8EBFF',
    schedule: { mode: 'daily', start_time: '08:30', end_time: '09:30' } }], [])
  const previousWx = global.wx
  const navigateTo = t.mock.fn()
  const showToast = t.mock.fn()
  global.wx = { navigateTo, showToast }
  t.after(() => { global.wx = previousWx })
  const save = t.mock.method(api, 'request', async () => ({}))
  const reload = t.mock.method(p, 'loadRange', async () => {})
  const scroll = t.mock.method(p, 'scrollToMinute', () => {})
  const open = () => p.openBlock({ currentTarget: { dataset: { id: 'reading', date, kind: 'scheduled', editTime: true } } })

  open()
  assert.deepEqual(p.data.modalOpen, { projectId: 'reading', title: '阅读', date, singleDayProject: false,
    emoji: '📚', color: '#C8EBFF',
    repeatIndex: 0, originalRepeatIndex: 0, selectedDays: {}, cycleStart: date, workDays: '', restDays: '', dayDate: '', timeMode: 'range',
    start: '08:30', end: '09:30', deadline: '09:30' })
  p.data.modalOpen.start = '10:00'
  await p.saveDraftProjectTime()
  assert.equal(showToast.mock.callCount(), 1)
  assert.equal(save.mock.callCount(), 0)
  p.data.modalOpen.end = '10:45'
  await p.saveDraftProjectTime()
  assert.deepEqual(save.mock.calls[0].arguments.slice(0, 3), [
    '/me/plan/projects/reading/schedule/time', 'PATCH', { start_time: '10:00', end_time: '10:45' }
  ])
  assert.equal(p.data.modalOpen, null)
  assert.equal(reload.mock.callCount(), 1)
  assert.deepEqual(scroll.mock.calls[0].arguments, [600])
  assert.equal(navigateTo.mock.callCount(), 0)

  open()
  p.data.modalOpen.timeMode = 'allDay'
  await p.saveDraftProjectTime()
  assert.deepEqual(save.mock.calls[1].arguments.slice(0, 3), [
    '/me/plan/projects/reading/schedule/time', 'PATCH', { start_time: null, end_time: null }
  ])

  open()
  p.openDraftProjectDetails()
  assert.deepEqual(navigateTo.mock.calls[0].arguments, [{ url: '/pages-projects/plan-schedule/index?id=reading' }])
})

test('removing a project from the calendar only removes the selected date', async t => {
  const date = beijingTodayKey()
  const p = page(calendar, { anchor: date, today: date })
  p.visible = true
  p.columns = calendarColumns([date], date, [], [{ id: 'reading', title: '阅读', today_only: date,
    schedule: { mode: 'once', start_date: date, deadline: '18:00' } }], [])
  const previousWx = global.wx
  const showModal = t.mock.fn()
  global.wx = { showModal, showToast() {} }
  t.after(() => { global.wx = previousWx })
  const request = t.mock.method(api, 'request', async () => {})
  const reload = t.mock.method(p, 'loadRange', async () => {})
  p.openBlock({ currentTarget: { dataset: { id: 'reading', date, kind: 'scheduled', editTime: true } } })
  assert.equal(p.data.modalOpen.timeMode, 'deadline')

  const cancelled = p.removeDraftArrangement()
  showModal.mock.calls[0].arguments[0].success({ confirm: false })
  await cancelled
  assert.equal(request.mock.callCount(), 0)
  assert.equal(p.data.modalOpen.projectId, 'reading')

  const removed = p.removeDraftArrangement()
  showModal.mock.calls[1].arguments[0].success({ confirm: true })
  await removed
  assert.deepEqual(request.mock.calls[0].arguments.slice(0, 2), [
    `/me/plan/projects/reading/arrangement/${date}`, 'DELETE'
  ])
  assert.equal(p.data.modalOpen, null)
  assert.equal(p.data.anchor, date)
  assert.equal(reload.mock.callCount(), 1)
})

test('existing projects can be added on the selected date as a deadline', async t => {
  const today = beijingTodayKey()
  const date = shift(today, 2)
  const p = page(agenda, { readyForProjects: true, anchor: date })
  p.visible = true
  const reading = { id: 'reading', title: '阅读', is_project_member: true, included: false,
    schedule: { mode: 'weekly', weekdays: [new Date(shift(date, 2) + 'T00:00:00Z').getUTCDay() || 7] } }
  p.projects = [reading, { id: 'foreign', title: '公开打卡项', included: false },
    { id: 'already-planned', title: '运动', is_project_member: true, included: true, schedule: { deadline: '17:00' } },
    { id: 'same-date', title: '当日限定', is_project_member: true, today_only: date },
    { id: 'other-date', title: '明日限定', is_project_member: true, today_only: shift(date, 1) }]
  const previousWx = global.wx
  global.wx = { showToast() {} }
  t.after(() => { global.wx = previousWx })
  const save = t.mock.method(api, 'request', async () => ({}))
  t.mock.method(p, 'loadRange', async () => {})
  const scroll = t.mock.method(p, 'scrollToMinute', () => {})
  p.openProjectDraft(date, 9 * 60, 10 * 60)
  assert.deepEqual(p.data.modalOpen.existingChoices.map(item => item.id), ['', 'reading', 'already-planned', 'same-date'])
  assert.equal(p.data.modalOpen.existingChoices[2].title, '运动 · 已安排')
  Object.assign(p.data.modalOpen, { source: 'existing', existingIndex: 1, timeMode: 'deadline', deadline: '18:00' })
  await p.createProject()
  assert.deepEqual(save.mock.calls[0].arguments.slice(0, 3), [
    '/me/plan/projects/reading/arrangement', 'PUT', { date, time: { deadline: '18:00' }, schedule: undefined }
  ])
  assert.equal(p.data.modalOpen, null)
  assert.equal(p.data.anchor, date)
  assert.equal(p.data.view, 'agenda')
  assert.equal(scroll.mock.callCount(), 0)

  const [before, target, after] = calendarColumns([today, date, shift(date, 1)], today, [],
    [{ ...reading, included_dates: [date], day_times: { [date]: { deadline: '18:00' } } }], [])
  assert.equal(before.blocks.length, 0)
  assert.equal(after.blocks.length, 0)
  assert.deepEqual([target.blocks[0].timeLabel, target.blocks[0].startMinute, target.blocks[0].endMinute,
    target.blocks[0].dayDate, target.blocks[0].isDeadline], ['18:00 截止', 1080, 1080, date, true])

  p.openProjectDraft(date, 9 * 60, 10 * 60)
  Object.assign(p.data.modalOpen, { source: 'existing', existingIndex: 2 })
  await p.createProject()
  assert.deepEqual(save.mock.calls[1].arguments.slice(0, 3), [
    '/me/plan/projects/already-planned/arrangement', 'PUT',
    { date, time: { start_time: '09:00', end_time: '10:00' }, schedule: undefined }
  ])

  p.openProjectDraft(date, 10 * 60, 11 * 60)
  Object.assign(p.data.modalOpen, { source: 'existing', existingIndex: 3, onlyToday: false })
  await p.createProject()
  assert.deepEqual(save.mock.calls[2].arguments.slice(0, 3), [
    '/me/plan/projects/same-date/arrangement', 'PUT',
    { date, time: { start_time: '10:00', end_time: '11:00' }, schedule: undefined }
  ])
})

test('the day timeline advances only after holding the half-turned page for one second', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const today = '2026-11-29'
  const [tomorrow, later] = ['2026-11-30', '2026-12-01']
  const period = calendarPeriod(today, today, 'day')
  assert.deepEqual(period.keys, [today])
  assert.equal(period.dateStrip.length, 7)
  assert.equal(period.nextDate, tomorrow)
  assert.equal(calendarPeriod('2099-12-31', today, 'day').nextDate, '')

  const p = page(calendar, { anchor: today, today, view: 'day', loading: false, nextDate: period.nextDate, nowTime: '08:00' })
  p.period = period
  p.entries = []
  p.projects = [{ id: 'untimed', title: '阅读' }]
  p.events = []
  p.renderColumns()
  const [column] = p.data.columns
  assert.equal(column.blocks.length, 0)
  assert.equal(p.data.unassignedProjects[0].id, 'untimed')
  assert.equal(p.data.gridWidth, column.minimumWidth + TIMELINE_GUTTER + EMPTY_LANE_WIDTH)
  p.toggleUnassignedTray()
  assert.equal(p.data.trayOpen, true)
  assert.equal(p.data.columns.length, 1)
  p.toggleUnassignedTray()
  const load = t.mock.method(p, 'loadRange', async resetScroll => {
    assert.equal(resetScroll, true)
    p.period = calendarPeriod(p.data.anchor, today, p.data.view)
    p.setData({ nextDate: p.period.nextDate })
  })
  const previousWx = global.wx
  global.wx = { getWindowInfo: () => ({ windowWidth: 375 }) }
  t.after(() => { global.wx = previousWx })
  const start = () => p.rememberTimelineTouch({ touches: [{ clientX: 250, clientY: 170 }] })
  const move = (x, y) => p.moveTimelineDrag({ touches: [{ clientX: x, clientY: y }] })
  const end = (x, y) => p.endTimelineDrag({ changedTouches: [{ clientX: x, clientY: y }] })
  const scroll = scrollLeft => p.trackTimelineScroll({ detail: { scrollLeft, scrollWidth: 420 } })
  scroll(0)
  start()
  scroll(45)
  move(100, 174)
  assert.equal(p.data.pageTurnProgress, 0)
  end(100, 174)
  start()
  move(210, 170)
  assert.equal(p.data.pageTurnProgress, 50)
  end(210, 170)
  start()
  move(150, 280)
  end(150, 280)
  start()
  move(330, 170)
  end(330, 170)
  start()
  move(150, 174)
  assert.equal(p.data.pageTurnProgress, 100)
  t.mock.timers.tick(500)
  move(245, 174)
  assert.equal(p.data.pageTurnProgress, 0)
  t.mock.timers.tick(1000)
  end(245, 174)
  start()
  move(150, 174)
  end(150, 174)
  t.mock.timers.tick(1000)
  assert.equal(load.mock.callCount(), 0)
  start()
  move(150, 174)
  assert.equal(p.data.pageTurnProgress, 100)
  t.mock.timers.tick(999)
  assert.equal(p.data.anchor, today)
  move(181, 173)
  assert.equal(p.data.pageTurnProgress, 100)
  t.mock.timers.tick(1)
  assert.deepEqual(p.period.keys, [tomorrow])
  assert.equal(p.data.nextDate, later)
  assert.equal(p.data.view, 'day')
  assert.equal(p.data.timelineScrollLeft, 0)
  assert.equal(p.data.pageTurnProgress, 0)
  end(150, 174)
  assert.equal(load.mock.callCount(), 1)

  scroll(22)
  start()
  move(335, 171)
  t.mock.timers.tick(1000)
  assert.equal(p.data.anchor, tomorrow)
  end(335, 171)
  scroll(0)
  start()
  move(335, 171)
  assert.equal(p.data.pageTurnProgress, 100)
  assert.equal(p.data.pageTurnDirection, 'previous')
  assert.equal(p.data.pageTurnDate, today)
  t.mock.timers.tick(1000)
  assert.equal(p.data.anchor, today)
  assert.equal(load.mock.callCount(), 2)
})

test('the schedule tab stays on the list and opens the selected date in a separate timeline page', t => {
  const today = '2026-12-01'
  t.mock.method(Date, 'now', () => Date.parse(today + 'T04:00:00Z'))
  const monday = '2026-11-30'
  const p = page(agenda, { anchor: monday, today, agendaMode: 'preview' })
  const timeline = page(calendar)
  const previousWx = global.wx
  const links = []
  global.wx = { navigateTo: ({ url }) => links.push(url) }
  t.after(() => { global.wx = previousWx })
  p.period = calendarPeriod(monday, today, 'agenda')
  assert.equal(p.period.keys.length, 14)
  assert.equal(p.period.keys[0], monday)
  assert.equal(p.period.keys.at(-1), '2026-12-13')
  assert.equal(p.period.nextDate, '')
  assert.equal(p.period.rangeLabel, '2026年11月30日 – 12月13日')
  assert.deepEqual(calendarPeriod('2099-12-31', today, 'agenda').keys, ['2099-12-31'])
  p.entries = []
  p.projects = [{ id: 'untimed', title: '阅读' }]
  p.events = [1, 2, 3].map(hour => ({ id: String(hour), date: monday, start: `0${hour}:00`, end: `0${hour}:30` }))
  p.renderColumns()
  assert.equal(p.data.columns.length, 0)
  assert.equal(p.data.agendaDays[0].blocks.length, 3)
  assert.equal(p.data.agendaDays[1].isToday, true)
  assert.equal(p.data.agendaDays[1].unassigned.length, 1)
  p.openTimeline({ currentTarget: { dataset: {} } })
  p.openTimeline({ currentTarget: { dataset: { date: today } } })
  assert.deepEqual(links, [`/pages/calendar-timeline/timeline?date=${today}`])
  timeline.onLoad({ date: today })
  assert.equal(timeline.data.anchor, today)
  assert.equal(timeline.data.view, 'day')
  assert.equal(p.data.anchor, monday)
  assert.equal(p.data.view, 'agenda')
  p.projects = []
  p.events = []
  p.renderColumns()
  assert.deepEqual(p.data.agendaDays.map(day => day.key), [monday])
})

test('the schedule list sorts by start time or deadline regardless of check-in status', () => {
  const today = '2026-11-23'
  const p = page(agenda, { anchor: today, today })
  p.period = calendarPeriod(today, today, 'agenda')
  p.projects = [
    { id: 'end-of-day', schedule: { mode: 'daily' } },
    { id: 'afternoon-deadline', schedule: { mode: 'daily', deadline: '15:00' } },
    { id: 'morning-range', schedule: { mode: 'daily', start_time: '08:00', end_time: '10:00' } }
  ]
  p.entries = [{ date: today, project_id: 'morning-range' }]
  p.events = [{ id: 'midday-event', date: today, start: '12:00', end: '13:00' }]

  p.renderColumns()

  assert.deepEqual(p.data.agendaDays[0].blocks.map(block => [block.id, block.timeLabel]), [
    ['morning-range', '08:00–10:00'],
    ['midday-event', '12:00–13:00'],
    ['afternoon-deadline', '15:00 截止'],
    ['end-of-day', '全天']
  ])
})

test('releasing a long pull at the top unlocks history and Today locks it again', t => {
  const today = '2026-11-24'
  const p = page(agenda, { anchor: today, today, agendaMode: 'preview' })
  const load = t.mock.method(p, 'loadRange', () => {})
  const touch = (x, y) => ({ touches: [{ clientX: x, clientY: y }] })
  const release = (x, y) => p.endHistoryPull({ touches: [], changedTouches: touch(x, y).touches })
  const largePullY = 330
  p.shiftRange(shiftEvent(-1))
  p.pickDate({ detail: { value: '2026-11-23' } })
  assert.equal(load.mock.callCount(), 0)

  p.trackAgendaScroll({ detail: { scrollTop: 30 } })
  p.startHistoryPull(touch(100, 90))
  p.moveHistoryPull(touch(100, largePullY))
  release(100, largePullY)
  assert.equal(p.data.historyUnlocked, false)

  p.trackAgendaScroll({ detail: { scrollTop: 0 } })
  p.startHistoryPull(touch(100, 90))
  p.moveHistoryPull(touch(101, 120))
  assert.equal(p.data.historyPull, 'pulling')
  const firstOffset = p.data.historyPullOffset
  p.moveHistoryPull(touch(101, 140))
  assert.ok(p.data.historyPullOffset > firstOffset)
  release(101, 140)
  assert.equal(p.data.historyUnlocked, false)
  assert.equal(p.data.historyPullOffset, 0)

  p.startHistoryPull(touch(100, 90))
  p.moveHistoryPull(touch(101, 170))
  assert.equal(p.data.historyPull, 'pulling')
  release(101, 170)
  assert.equal(p.data.historyUnlocked, false)

  p.startHistoryPull(touch(100, 90))
  p.moveHistoryPull(touch(101, largePullY))
  assert.equal(p.data.historyPull, 'ready')
  assert.ok(p.data.historyPullOffset > 150)
  release(101, 140)
  assert.equal(p.data.historyUnlocked, false)

  p.startHistoryPull(touch(100, 90))
  p.moveHistoryPull(touch(101, largePullY))
  p.cancelHistoryPull()
  release(101, largePullY)
  assert.equal(p.data.historyPull, '')
  assert.equal(p.data.historyPullOffset, 0)
  assert.equal(p.data.historyUnlocked, false)

  p.startHistoryPull(touch(100, 90))
  p.moveHistoryPull(touch(101, largePullY))
  assert.equal(p.data.historyUnlocked, false)
  release(101, largePullY)
  assert.equal(p.data.historyUnlocked, true)
  assert.equal(p.data.anchor, '2026-11-10')
  assert.equal(calendarPeriod(p.data.anchor, today, 'agenda').keys.at(-1), '2026-11-23')
  p.shiftRange(shiftEvent(-1))
  assert.equal(p.data.anchor, '2026-10-27')
  p.goToday()
  assert.equal(p.data.anchor, today)
  assert.equal(p.data.historyUnlocked, false)
  assert.equal(p.data.agendaScrollTarget, 'calendar-agenda-top')
  assert.equal(load.mock.callCount(), 3)
})

test('the single-day schedule stays on today and drops the browsing date when collapsed', t => {
  const today = '2026-11-24'
  const tomorrow = '2026-11-25'
  const p = page(agenda, { anchor: today, today })
  const load = t.mock.method(p, 'loadRange', () => {})
  const pickTomorrow = () => p.pickDate({ detail: { value: tomorrow } })

  pickTomorrow()
  p.jumpToDate({ currentTarget: { dataset: { date: tomorrow } } })
  p.startHistoryPull({ touches: [{ clientX: 100, clientY: 90 }] })
  p.unlockHistory()
  assert.equal(p.historyTouch, null)
  assert.equal(p.data.anchor, today)
  assert.equal(p.data.historyUnlocked, false)
  assert.equal(load.mock.callCount(), 0)

  p.setAgendaMode('preview', false)
  pickTomorrow()
  assert.equal(p.data.anchor, tomorrow)
  p.unlockHistory()
  assert.equal(p.data.historyUnlocked, true)
  p.setAgendaMode('today', false)
  assert.equal(p.data.anchor, today)
  assert.equal(p.data.historyUnlocked, false)
  assert.equal(load.mock.callCount(), 3)
})

test('the time axis follows the schedule history lock', () => {
  const today = beijingTodayKey()
  const yesterday = shift(today, -1)
  const p = page(calendar)
  p.onLoad({ date: yesterday })
  assert.equal(p.data.anchor, today)
  p.onLoad({ date: yesterday, history: '1' })
  assert.equal(p.data.anchor, yesterday)
  let resetEvent
  p.getOpenerEventChannel = () => ({ emit: name => { resetEvent = name } })
  p.loadRange = () => {}
  p.goToday()
  assert.equal(p.data.anchor, today)
  assert.equal(p.data.historyUnlocked, false)
  assert.equal(resetEvent, 'resetScheduleHistory')
})

test('the schedule shows planned projects and uses check-in records only for status', () => {
  const today = '2026-11-23'
  const yesterday = shift(today, -1)
  const tomorrow = shift(today, 1)
  const projects = [
    { id: 'timed', title: '跑步', schedule: { mode: 'daily', start_time: '08:00', end_time: '09:00' } },
    { id: 'untimed', title: '阅读', history: [
      { effective_date: yesterday, schedule: { mode: 'weekly', weekdays: [7] } },
      { effective_date: today, schedule: { mode: 'weekdays' } }
    ] },
    { id: 'excluded', title: '喝水', excluded_dates: [today], schedule: { mode: 'daily' } }
  ]
  const entries = [
    { id: 'record-1', project_id: 'timed', date: today, created_at: `${today}T13:30:00+08:00` },
    { id: 'record-2', project_id: 'untimed', date: today },
    { id: 'record-3', project_id: 'excluded', date: today },
    { id: 'record-4', project_id: 'outside-planning', date: today },
    { id: 'record-5', project_id: 'untimed', date: yesterday, skipped: true }
  ]
  const events = [{ id: 'personal', title: '个人日程', date: today, start: '14:00', end: '15:00', color: '#2563eb' }]
  const [past, current, next] = calendarColumns([yesterday, today, tomorrow], today, entries, projects, events)
  assert.deepEqual(current.blocks.map(block => [block.id, block.kind]), [
    ['personal', 'event'], ['timed', 'scheduled'], ['untimed', 'scheduled']
  ])
  const [, timed, untimed] = current.blocks
  assert.deepEqual(current.unassigned, [])
  assert.deepEqual([untimed.timeMode, untimed.timeLabel, untimed.isPinned], ['allDay', '全天', true])
  assert.equal(untimed.status, '已打卡')
  assert.equal(untimed.repeatLabel, '周一至周五')
  assert.equal(past.blocks.find(block => block.id === 'untimed').repeatLabel, '周日')
  assert.equal(current.blocks[0].repeatLabel, undefined)
  assert.equal(timed.timeLabel, '08:00–09:00')
  assert.equal(timed.repeatLabel, '每天')
  assert.equal(timed.checked, true)
  assert.equal(timed.lane, 0)
  assert.deepEqual(past.unassigned, [])
  assert.equal(past.blocks.find(block => block.id === 'untimed').status, '已跳过')
  assert.equal(past.blocks.find(block => block.id === 'excluded').status, '未打卡')
  assert.equal(next.blocks[0].status, '待打卡')
  const [unavailable] = calendarColumns([today], today, [], projects, [], new Set(['2026-11']))
  assert.equal(unavailable.blocks[0].status, '打卡状态暂不可用')
  assert.equal(unavailable.blocks[0].checked, false)
})

test('a day-specific time takes precedence without creating a recurring schedule', () => {
  const today = '2026-11-23'
  const tomorrow = '2026-11-24'
  const projects = [{ id: 'reading', title: '阅读', day_times: { [today]: { deadline: '18:00' } } }]
  const [current, next] = calendarColumns([today, tomorrow], today, [], projects, [])
  assert.deepEqual(current.unassigned, [])
  assert.deepEqual(current.blocks.map(block => [block.itemKind, block.timeMode, block.repeatLabel, block.timeLabel]),
    [['checkin', 'deadline', '仅当天', '18:00 截止']])
  assert.deepEqual(next.blocks, [])
  assert.deepEqual(next.unassigned.map(block => [block.itemKind, block.timeMode, block.repeatLabel]),
    [['checkin', 'unassigned', '']])
})

test('completed unassigned projects follow pending projects and schedule taps open project details', t => {
  const today = beijingTodayKey()
  const yesterday = shift(today, -1)
  const tomorrow = shift(today, 1)
  const projects = [{ id: 'finished', title: '阅读' }, { id: 'pending', title: '训练' },
    { id: 'timed/project', title: '散步', schedule: { mode: 'daily', start_time: '08:00', end_time: '09:00' } }]
  const [past, current, future] = calendarColumns([yesterday, today, tomorrow], today,
    [{ date: today, project_id: 'finished' }], projects, [])
  assert.deepEqual(current.unassigned.map(block => block.id), ['pending', 'finished'])
  assert.deepEqual(future.unassigned.map(block => block.id), ['finished', 'pending'])
  const p = page(calendar)
  p.columns = [past, current, future]
  const previousWx = global.wx
  const links = []
  global.wx = { navigateTo: ({ url }) => links.push(url) }
  t.after(() => { global.wx = previousWx })
  const tap = (date, id = 'finished') => p.openBlock({ currentTarget: { dataset: { id, date, kind: 'scheduled' } } })
  tap(today)
  tap(yesterday)
  tap(tomorrow)
  tap(today, 'timed/project')
  assert.deepEqual(links, [...Array(3).fill('/pages-projects/plan-schedule/index?id=finished'),
    '/pages-projects/plan-schedule/index?id=timed%2Fproject'])
})

test('an existing personal event can still be edited and read in planning', async t => {
  const today = beijingTodayKey()
  const p = page(calendar)
  const planner = page(manager)
  const stored = new Map([['old-event', { id: 'old-event', title: '阅读', date: today, start: '18:00', end: '19:00', color: '#2563EB' }]])
  const previousWx = global.wx
  global.wx = { getStorageSync: () => [] }
  app.getProfile = async () => ({ id: 'personal-plan-user' })
  t.after(() => { p.onUnload(); global.wx = previousWx; delete app.getProfile })
  t.mock.method(api, 'request', async (path, method, body) => {
    if (path.startsWith('/me/plan/events?')) return [...stored.values()]
    if (path.startsWith('/me/plan/events/') && method === 'PUT') {
      const id = path.split('/').at(-1)
      const record = { id, ...body }
      stored.set(id, record)
      return record
    }
    assert.match(path, /^\/me\/plan\/projects/)
    return []
  })
  p.onLoad()
  await p.onShow()
  p.openBlock({ currentTarget: { dataset: { id: 'old-event', date: today, kind: 'event' } } })
  p.data.modalOpen.title = '读书'
  await p.saveEvent()
  assert.equal(p.data.modalOpen, null)
  assert.equal(p.data.columns.find(day => day.key === today).blocks[0].title, '读书')
  planner.guideUserId = 'personal-plan-user'
  await planner.loadPersonalEvents()
  assert.deepEqual(planner.data.personalEvents, [...stored.values()])
})

test('the multi-day agenda tracks its visible date and reveals date jumping after more than three days in one direction', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const today = '2026-11-25'
  const p = page(agenda, { anchor: today, today, agendaVisibleDate: today, agendaMode: 'preview', loading: false })
  const pinnedRow = { top: 12, dataset: { date: today } }
  const nextRow = { top: 250, dataset: { date: '2026-12-05' } }
  const query = { select: () => query, selectAll: () => query, boundingClientRect: () => query,
    exec: callback => callback([{ top: 100 }, [pinnedRow, nextRow]]) }
  p.createSelectorQuery = () => query
  const scrollTo = (date, scrollTop) => {
    pinnedRow.dataset.date = date
    p.trackAgendaScroll({ detail: { scrollTop } })
    t.mock.timers.tick(70)
    assert.equal(p.data.agendaVisibleDate, date)
  }

  scrollTo('2026-11-28', 180)
  assert.equal(p.data.agendaDateJumpVisible, false)
  scrollTo('2026-11-29', 270)
  assert.equal(p.data.agendaDateJumpVisible, true)
  scrollTo('2026-11-28', 180)
  assert.equal(p.data.agendaDateJumpVisible, false)
  scrollTo(today, 0)
  assert.equal(p.data.agendaDateJumpVisible, true)
  p.resetAgendaScroll()
  assert.equal(p.data.agendaVisibleDate, today)
  assert.equal(p.data.agendaDateJumpVisible, false)
})

test('creating from the schedule list uses its pinned date rather than the range start', t => {
  const today = beijingTodayKey()
  const yesterday = shift(today, -1)
  const target = shift(today, 6)
  const next = shift(target, 1)
  const p = page(agenda, { anchor: today, today, nowTime: '16:00', readyForProjects: true, agendaMode: 'preview' })
  p.visible = true
  const previousWx = global.wx
  const messages = []
  global.wx = { showToast: ({ title }) => messages.push(title) }
  t.after(() => { global.wx = previousWx })
  const rows = [{ top: -500, dataset: { date: today } }, { top: -5, dataset: { date: target } },
    { top: 240, dataset: { date: next } }]
  const query = { select: () => query, selectAll: () => query, boundingClientRect: () => query,
    exec: callback => callback([{ top: 120 }, rows]) }
  p.createSelectorQuery = () => query
  p.newAgendaProject()
  assert.equal(p.data.modalOpen.date, target)
  assert.equal(p.data.modalOpen.start, '09:00')
  assert.equal(p.data.anchor, today)
  p.closeDraft()
  rows[1].dataset.date = yesterday
  p.newAgendaProject()
  assert.equal(p.data.modalOpen, null)
  assert.deepEqual(messages, ['历史日期不能新建日程'])
})

test('the agenda mode style morphs one list from the header block onto the rails', () => {
  const p = page(agenda)
  const rest = p.agendaModeStyle(0)
  const preview = p.agendaModeStyle(1)
  assert.deepEqual(p.agendaModeStyle(3), preview)
  assert.deepEqual(p.agendaModeStyle(-1), rest)
  const geometry = style => ({ stageTop: style.agendaStageTop, rail: style.agendaRailSize, scale: style.agendaRailScale,
    opacity: style.agendaRowsOpacity, pad: style.agendaItemsPad, left: style.agendaBlockLeft, width: style.agendaBlockWidth,
    height: style.agendaBlockHeight, bar: style.agendaBarFade, railText: style.agendaRailFade, fill: style.agendaRailFill })
  assert.deepEqual(geometry(rest), { stageTop: 132, rail: 0, scale: 0, opacity: 0, pad: 24, left: 24, width: 702, height: 132, bar: 1, railText: 0, fill: 0 })
  assert.deepEqual(geometry(preview), { stageTop: 0, rail: 168, scale: 1, opacity: 1, pad: 20, left: 0, width: 168, height: 232, bar: 0, railText: 1, fill: 1 })
  const half = geometry(p.agendaModeStyle(0.5))
  // Halfway through the swipe the block is already exactly one rail wide, so the rest of the travel
  // only grows it taller and fades in the remaining days - it never covers the cards on the way.
  assert.deepEqual(half, { stageTop: 66, rail: 168, scale: 1, opacity: 0.25, pad: 22, left: 0, width: 168, height: 132, bar: 0, railText: 0, fill: 1 })
  const early = geometry(p.agendaModeStyle(0.25))
  assert.deepEqual({ rail: early.rail, width: early.width, height: early.height, opacity: early.opacity, bar: early.bar },
    { rail: 84, width: 435, height: 132, opacity: 0, bar: 0.33 })
  // The first rail has stopped growing before the other days are fully visible.
  // This keeps their cards separate from the
  // column that was widening.
  const late = p.agendaModeStyle(0.6)
  assert.deepEqual({ rail: late.agendaRailSize, scale: late.agendaRailScale, opacity: late.agendaRowsOpacity }, { rail: 168, scale: 1, opacity: 0.42 })
  // The two text layouts sit in different places, so their fades must never overlap.
  for (let value = 0; value <= 1.001; value += 0.05) {
    const style = p.agendaModeStyle(value)
    assert.ok(!style.agendaBarFade || !style.agendaRailFade, `both fades visible at ${value}`)
  }
  for (let value = 0; value < 1; value += 0.05) {
    assert.ok(p.agendaModeStyle(value).agendaRowsOpacity <= p.agendaModeStyle(value + 0.05).agendaRowsOpacity, `row reveal ran backwards at ${value}`)
  }
})

test('a horizontal drag morphs the schedule list between today and preview mode', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const today = beijingTodayKey()
  const p = page(agenda, { anchor: today, today, loading: false })
  p.period = calendarPeriod(today, today, 'agenda')
  p.entries = []
  p.projects = [{ id: 'untimed', title: '阅读' }]
  p.events = []
  p.renderColumns()
  assert.equal(p.data.focusDay.key, today)
  assert.equal(p.data.agendaDays[0].key, today)
  assert.equal(p.data.agendaMode, 'today')
  const touch = (x, y, time, ending = false) => ({
    touches: ending ? [] : [{ identifier: 1, clientX: x, clientY: y }],
    changedTouches: [{ identifier: 1, clientX: x, clientY: y }],
    timeStamp: time
  })
  const press = (x, time) => p.startAgendaSwipe(touch(x, 300, time))
  const drag = (x, time, y = 300) => p.moveAgendaSwipe(touch(x, y, time))
  const release = (x, time) => p.endAgendaSwipe(touch(x, 300, time, true))
  press(100, 0)
  drag(112, 16)
  drag(222, 32)
  assert.equal(p.data.agendaProgress, 0.5)
  assert.equal(p.data.agendaRailSize, 168)
  assert.equal(p.data.agendaRowsOpacity, 0.25)
  assert.equal(p.data.agendaMode, 'today')
  release(222, 48)
  assert.equal(p.data.agendaMode, 'preview')
  assert.equal(p.data.agendaStageTop, 0)
  assert.equal(p.data.agendaBlockWidth, 168)
  assert.equal(p.data.agendaRailSize, 168)
  assert.equal(p.data.agendaRowsOpacity, 1)
  assert.equal(p.data.agendaModeAnimating, true)
  t.mock.timers.tick(200)
  assert.equal(p.data.agendaModeAnimating, false)
  // The release also lands a tap on whatever the finger lifted over, so the rail must ignore it.
  const jumps = []
  const previousWx = global.wx
  global.wx = { navigateTo: url => jumps.push(url) }
  try {
    p.openTimeline({ currentTarget: { dataset: { date: today } } })
    assert.deepEqual(jumps, [])
  } finally {
    global.wx = previousWx
  }
  press(222, 0)
  drag(210, 16)
  drag(182, 200)
  release(182, 400)
  assert.equal(p.data.agendaMode, 'preview')
  assert.equal(p.data.agendaProgress, 1)
  press(222, 0)
  drag(210, 16)
  drag(100, 32)
  assert.equal(p.data.agendaProgress, 0.5)
  release(100, 48)
  assert.equal(p.data.agendaMode, 'today')
  assert.equal(p.data.agendaProgress, 0)
  // A short drag, the opposite direction and a vertical scroll all hand the touch back.
  press(100, 0)
  drag(112, 16)
  drag(140, 200)
  release(140, 400)
  assert.equal(p.data.agendaProgress, 0)
  press(100, 0)
  drag(40, 16)
  drag(20, 32)
  release(20, 48)
  assert.equal(p.data.agendaProgress, 0)
  press(100, 0)
  drag(104, 16, 420)
  release(104, 32)
  assert.equal(p.data.agendaProgress, 0)
})

test('calendar creation schedules an all-day todo on the selected future date', async t => {
  const today = beijingTodayKey()
  const target = shift(today, 3)
  const p = page(calendar)
  const projects = []
  const time = { start_time: null, end_time: null }
  const previousWx = global.wx
  global.wx = { getStorageSync: () => [], showToast() {} }
  app.getProfile = async () => ({ id: 'calendar-project-user' })
  t.after(() => { p.onUnload(); global.wx = previousWx; delete app.getProfile })
  const request = t.mock.method(api, 'request', async (path, method, body) => {
    if (path === '/me/plan/projects/today' && method === 'POST') {
      assert.deepEqual(body, { title: '读书', emoji: p.data.modalOpen.emoji, color: p.data.colors[0].value, today_only: target, plan_time: time })
      const project = { id: 'reading', title: '读书了么', today_only: target, schedule: { mode: 'once', start_date: target } }
      projects.push(project)
      return project
    }
    if (path === '/me/plan/projects?include_expired=true') return projects.slice()
    assert.match(path, /^\/me\/plan\/(?:events\?|projects\/checkins\?)/)
    return []
  })
  p.onLoad()
  await p.onShow()
  p.setData({ anchor: target, nowTime: '18:12' })
  p.newProject({ currentTarget: { dataset: {} } })
  assert.equal(p.data.modalOpen.onlyToday, true)
  assert.deepEqual([p.data.modalOpen.date, p.data.modalOpen.start, p.data.modalOpen.end], [target, '09:00', '10:00'])
  p.data.modalOpen.title = '读书了么'
  p.data.modalOpen.timeMode = 'allDay'
  await p.createProject()
  assert.equal(p.data.modalOpen, null)
  assert.equal(p.data.view, 'day')
  assert.equal(p.data.columns[0].blocks[0].id, 'reading')
  assert.equal(p.data.columns[0].blocks[0].timeLabel, '全天')
  assert.equal(isPlannedOn(projects[0], today), false)
  assert.equal(isPlannedOn(projects[0], shift(target, 1)), false)
  assert.equal(request.mock.calls.filter(call => call.arguments[1] === 'POST').length, 1)
})

test('a long-term calendar draft saves time, icon and weekly pattern without navigating', async t => {
  const today = beijingTodayKey()
  const p = page(calendar, { readyForProjects: true, anchor: today })
  p.visible = true
  const previousWx = global.wx
  t.after(() => { global.wx = previousWx })
  const toasts = []
  global.wx = { showToast: ({ title }) => toasts.push(title), navigateTo: () => assert.fail('Calendar form navigated') }
  const load = t.mock.method(p, 'loadRange', async () => {})
  const request = t.mock.method(api, 'request', async (path, method, body) => {
    assert.equal(path, '/projects')
    assert.equal(method, 'POST')
    assert.deepEqual(body, { title: '阅读', emoji: '📚', color: '#D2C3F7', visibility: 'friends',
      plan_time: { start_time: '09:00', end_time: '10:00' }, plan_schedule: { mode: 'weekly', weekdays: [1] } })
    return { id: 'reading' }
  })
  p.openProjectDraft(shift(today, 1), 9 * 60, 10 * 60)
  assert.equal(p.data.modalOpen.onlyToday, true)
  Object.assign(p.data.modalOpen, { onlyToday: false, title: '阅读', emoji: '📚', repeatIndex: p.data.repeatModes.findIndex(mode => mode.id === 'weekly') })
  await p.createProject()
  assert.deepEqual(toasts, ['请至少选择一天'])
  assert.equal(request.mock.callCount(), 0)
  p.data.modalOpen.selectedDays = { 1: true }
  await p.createProject()
  assert.equal(p.data.modalOpen, null)
  assert.equal(p.data.view, 'day')
  assert.equal(p.data.savingEvent, false)
  assert.equal(new Date(p.data.anchor + 'T00:00:00Z').getUTCDay(), 1)
  assert.equal(load.mock.callCount(), 1)
  assert.equal(request.mock.callCount(), 1)
})

test('a local event stays on device after failed import and is cleared only after successful retry', async t => {
  const today = beijingTodayKey()
  const events = [{ id: 'legacy-1', title: '读书', date: today, start: '18:00', end: '19:00', color: '#E7D5FF' }]
  const previousWx = global.wx
  let legacy = events
  let attempts = 0
  global.wx = { getStorageSync: () => legacy, removeStorageSync: () => { legacy = undefined } }
  t.after(() => { global.wx = previousWx })
  t.mock.method(api, 'request', async (path, _method, body) => {
    if (path.endsWith('/import')) {
      assert.deepEqual(body.events, events)
      if (++attempts === 1) throw new Error('network error')
      return
    }
    return events
  })
  await assert.rejects(getPlanEvents('legacy-user', today, today), error => error.legacyEvents === events)
  assert.equal(legacy, events)
  assert.deepEqual(await getPlanEvents('legacy-user', today, today), events)
  assert.equal(legacy, undefined)
})

test('project detail saves cycle and icon edits in place and discards a dismissed cycle draft', async t => {
  const project = { id: 'a', emoji: '💧', schedule: { mode: 'daily' } }
  const iconRecord = { emoji: '💧', default_emoji: '💧' }
  const p = page(scheduleDetail, { project, iconRecord })
  p.projectId = 'a'
  const request = t.mock.method(api, 'request', async path => path.endsWith('/my-icon')
    ? { ...iconRecord, emoji: '📚' } : { schedule: { mode: 'weekdays' } })
  const open = sheet => p.openSheet({ currentTarget: { dataset: { sheet } } })
  open('schedule')
  p.selectMode({ detail: { value: 'weekly' } })
  p.closeSheet()
  open('schedule')
  assert.equal(p.data.mode, 'daily')
  p.selectMode({ detail: { value: 'weekdays' } })
  await p.save()
  assert.equal(p.data.sheet, '')
  assert.equal(p.data.repeatLabel, '周一至周五')
  open('icon')
  await p.pickEmoji({ currentTarget: { dataset: { value: '📚' } } })
  assert.equal(p.data.sheet, '')
  assert.equal(p.data.project.emoji, '📚')
  assert.deepEqual(request.mock.calls.map(call => call.arguments.slice(0, 3)), [
    ['/me/plan/projects/a/schedule', 'PUT', { mode: 'weekdays' }],
    ['/projects/a/my-icon', 'PUT', { emoji: '📚' }]
  ])
})

test('saving only today uses the server date and schedules no other day', async t => {
  const today = beijingTodayKey()
  const schedule = { mode: 'once', start_date: today }
  const p = page(scheduleDetail, { project: { id: 'a', included: false, schedule: { mode: 'daily' } } })
  const request = t.mock.method(api, 'request', async () => ({ schedule }))
  assert.equal(p.data.modes.find(mode => mode.id === 'once').label, '仅今天')
  p.openSheet({ currentTarget: { dataset: { sheet: 'schedule' } } })
  p.selectMode({ detail: { value: 'once' } })
  await p.save()
  assert.deepEqual(request.mock.calls[0].arguments.slice(0, 3),
    ['/me/plan/projects/a/schedule', 'PUT', { mode: 'once' }])
  assert.equal(p.data.sheet, '')
  assert.deepEqual(p.data.project.schedule, schedule)
  const tomorrow = shift(today, 1)
  assert.equal(isPlannedOn(p.data.project, today, undefined, tomorrow), true)
  assert.equal(isPlannedOn(p.data.project, tomorrow, undefined, tomorrow), false)
})

test('the last participant exits a starter project without deleting it', async t => {
  const project = { id: 'starter', member_count: 1, visibility: 'public', is_project_member: true, starter_mode: 'timer' }
  const detail = page(scheduleDetail)
  detail.projectId = project.id
  detail.loadUid = () => {}
  const request = t.mock.method(api, 'request', async () => [project])
  const previous = global.wx
  global.wx = { showModal({ title, success }) {
    assert.equal(title, '确认退出待办？')
    success({ confirm: true })
  }, navigateBack() {} }
  t.after(() => { global.wx = previous })
  await detail.load()
  assert.equal(detail.data.canDeleteProject, false)
  await detail.removeProject()
  assert.deepEqual(request.mock.calls.at(-1).arguments.slice(0, 2), ['/me/plan/projects/starter?action=leave', 'DELETE'])
})

test('inline UID controls confirm rotation and only show a tick after copying succeeds', t => {
  const p = page(scheduleDetail, { uidRecord: { uid: 'A123456789BC' } })
  const previousWx = global.wx
  const copy = t.mock.fn()
  const modal = t.mock.fn()
  global.wx = { setClipboardData: copy, showModal: modal }
  t.after(() => { p.onUnload(); global.wx = previousWx })
  p.resetUid = t.mock.fn()
  p.copyUid()
  const clipboard = copy.mock.calls[0].arguments[0]
  assert.equal(clipboard.data, 'A123456789BC')
  assert.equal(p.data.uidCopied, false)
  clipboard.success()
  assert.equal(p.data.uidCopied, true)
  p.confirmUidReset()
  const confirm = modal.mock.calls[0].arguments[0].success
  confirm({ confirm: false })
  assert.equal(p.resetUid.mock.callCount(), 0)
  confirm({ confirm: true })
  assert.equal(p.resetUid.mock.callCount(), 1)
})

test('UID search shows the imported daily project under scheduled and name search still filters locally', async t => {
  const projects = [{ id: 'shared', title: '阅读了么', included: true, is_project_member: true, schedule: { mode: 'daily' } },
    { id: 'other', title: '散步了么', included: true, is_project_member: true, schedule: { mode: 'daily', deadline: '18:00' } }]
  const p = page(manager, { query: 'a1b2-c3d4-e5f6' })
  const request = t.mock.method(api, 'request', async path => path.endsWith('/import-uid')
    ? { project_id: 'shared' } : projects)
  await p.searchUid()
  assert.deepEqual(request.mock.calls[0].arguments.slice(0, 3),
    ['/me/plan/projects/import-uid', 'POST', { credential: 'A1B2C3D4E5F6' }])
  assert.deepEqual(p.data.sections.find(section => section.id === 'scheduled').projects.map(item => [item.id, item.scheduleLabel]),
    [['shared', '每天']])
  p.setQuery({ detail: { value: '散步' } })
  assert.deepEqual(p.data.sections[0].projects.map(item => item.id), ['other'])
  assert.equal(request.mock.callCount(), 2)
})

test('manager groups joined projects by recurrence or a date-specific plan', () => {
  const today = beijingTodayKey()
  const p = page(manager)
  p.showProjects([
    { id: 'daily', included: true },
    { id: 'tomorrow', included: true, today_only: shift(today, 1),
      schedule: { mode: 'once', start_date: shift(today, 1), deadline: '17:00' } },
    { id: 'removedToday', included: true, excluded_dates: [today], schedule: { start_time: '09:00', end_time: '10:00' } },
    { id: 'onlyToday', included: false, included_dates: [today] },
    { id: 'available', is_project_member: false, included: false },
    { id: 'joined', is_project_member: true, included: false }
  ])
  assert.deepEqual(p.data.sections.map(section => section.projects.map(item => item.id)), [
    ['tomorrow', 'removedToday', 'onlyToday'], ['daily', 'joined']
  ])
  assert.equal(p.data.sections[0].projects.find(item => item.id === 'onlyToday').timeLabel, '全天')
  assert.equal(isPlannedOn({ is_project_member: true, included: false }, today), true)
  assert.equal(isPlannedOn({ is_project_member: false, included: true }, today), false)
})

test('the planner lists public projects until the account leaves them', () => {
  const today = beijingTodayKey()
  const tomorrow = shift(today, 1)
  const project = { id: 'work', title: '上班了么', visibility: 'public', is_project_member: false,
    included: true, schedule: { mode: 'daily' } }
  assert.equal(isPlannedOn(project, today), true)
  assert.equal(isPlannedOn({ ...project, excluded_dates: [today] }, today), false)
  assert.equal(isPlannedOn({ ...project, excluded_dates: [today] }, tomorrow), true)
  assert.equal(isPlannedOn({ ...project, included: false }, tomorrow), false)

  const p = page(manager)
  p.showProjects([{ ...project, hidden: true, included: false }])
  assert.equal(p.data.projects.length, 0)
  assert.equal(p.data.sections.flatMap(section => section.projects).length, 0)
  p.showProjects([project])
  assert.deepEqual(p.data.projects.map(item => item.id), ['work'])
})

test('changing or removing a schedule preserves the earlier plan', () => {
  const today = '2026-11-16'
  const oldDate = '2026-11-09'
  const project = {
    id: 'exercise', title: '练了么', included: false, created_date: '2026-11-01',
    schedule: { mode: 'weekly', weekdays: [2] },
    history: [
      { effective_date: '2026-11-01', included: true, schedule: { mode: 'daily' } },
      { effective_date: today, included: false, schedule: { mode: 'weekly', weekdays: [2] } }
    ]
  }
  assert.equal(isPlannedOn(project, oldDate, undefined, today), true)
  assert.equal(isPlannedOn(project, today, undefined, today), false)
  assert.equal(isPlannedOn(project, '2026-10-31', undefined, today), false)
})

test('hidden periods survive restore and temporary date overrides cannot bypass hidden', () => {
  const project = {
    included: true, hidden: false, included_dates: ['2026-11-12'],
    history: [
      { effective_date: '2026-11-01', included: true, hidden: false, schedule: { mode: 'daily' } },
      { effective_date: '2026-11-10', included: false, hidden: true, schedule: { mode: 'daily' } },
      { effective_date: '2026-11-16', included: true, hidden: false, schedule: { mode: 'daily' } }
    ]
  }
  assert.equal(isPlannedOn(project, '2026-11-09', undefined, '2026-11-16'), true)
  assert.equal(isPlannedOn(project, '2026-11-12', undefined, '2026-11-16'), false)
  assert.equal(isPlannedOn(project, '2026-11-16', undefined, '2026-11-16'), true)
  const currentlyHidden = { ...project, hidden: true, history: project.history.slice(0, 2) }
  assert.equal(isPlannedOn(currentlyHidden, '2026-11-09', undefined, '2026-11-16'), true)
  assert.equal(isPlannedOn(currentlyHidden, '2026-11-16', undefined, '2026-11-16'), false)
})

test('today overrides restore a removed day without enabling its recurring schedule', () => {
  const today = '2026-11-16'
  const project = { included: false, schedule: { mode: 'daily' }, included_dates: [today],
    history: [{ effective_date: '2026-11-01', included: false, schedule: { mode: 'daily' } }] }
  assert.equal(isPlannedOn(project, today, undefined, today), true)
  assert.equal(isPlannedOn(project, shift(today, 1), undefined, today), false)
  assert.equal(isPlannedOn({ ...project, excluded_dates: [today] }, today, undefined, today), false)
})

test('month arrows can move both ways from every month including four-week February', () => {
  const p = page(statistics, { calendarExpanded: true })
  let destination
  p.selectDate = value => { destination = value }
  for (let year = 2001; year < 2099; year++) {
    for (let month = 1; month <= 12; month++) {
      p.data.selectedDate = year + '-' + String(month).padStart(2, '0') + '-15'
      for (const delta of [-1, 1]) {
        p.shiftPeriod(shiftEvent(delta))
        assert.equal(destination, new Date(Date.UTC(year, month - 1 + delta, 15)).toISOString().slice(0, 10))
      }
    }
  }
  p.data.selectedDate = '2027-02-15'
  p.shiftPeriod(shiftEvent(1))
  assert.equal(destination, '2027-03-15')
  p.shiftPeriod(shiftEvent(-1))
  assert.equal(destination, '2027-01-15')
  p.data.selectedDate = '2028-01-31'
  p.shiftPeriod(shiftEvent(1))
  assert.equal(destination, '2028-02-29')
})

test('week arrows, month picker and Today navigate without depending on adjacent date cells', () => {
  const p = page(statistics, { calendarExpanded: false, selectedDate: '2027-02-15', today: beijingTodayKey() })
  const destinations = []
  p.selectDate = value => { destinations.push(value) }
  p.shiftPeriod(shiftEvent(-1))
  p.shiftPeriod(shiftEvent(1))
  p.selectMonth({ detail: { value: '2028-02' } })
  p.load = () => destinations.push(beijingTodayKey())
  p.goToday()
  assert.deepEqual(destinations, ['2027-02-08', '2027-02-22', '2028-02-01', beijingTodayKey()])
})

test('history route selects the requested valid past date and rejects invalid or future dates', () => {
  const today = beijingTodayKey()
  const p = page(habitDetail)
  p.onLoad({ id: 'exercise', date: '2024-02-29' })
  assert.equal(p.data.selectedDate, '2024-02-29')
  assert.equal(p.data.year, 2024)
  assert.equal(p.data.month, 2)
  for (const date of ['2025-02-29', 'broken', shift(today, 1)]) {
    p.onLoad({ id: 'exercise', date })
    assert.equal(p.data.selectedDate, today)
  }
})

test('a historical planned day with no check-in opens an empty history instead of a missing-project error', async t => {
  const p = page(habitDetail)
  p.onLoad({ id: 'exercise', date: '2024-02-29' })
  p.loadDayPosts = async date => { assert.equal(date, '2024-02-29') }
  t.mock.method(api, 'request', async path => {
    if (path === '/me/plan/projects') return [{ id: 'exercise', title: '练了么', included: true }]
    if (path === '/me/statistics/projects' || path === '/me/checkins?month=2024-02') return []
    assert.fail('Unexpected path: ' + path)
  })
  await p.load()
  assert.equal(p.data.loadError, false)
  assert.equal(p.data.habit.total_days, 0)
  assert.equal(p.data.habit.completed_days, 0)
  assert.equal(p.data.selectedEntry, null)
  assert.equal(p.data.selectedDate, '2024-02-29')
})

test('adding today lists excluded and removed-day projects, excludes hidden, and only writes the date override', async t => {
  const today = beijingTodayKey()
  const projects = [
    { id: 'excluded', title: '练了么', included: false, schedule: { mode: 'weekly', weekdays: [1] } },
    { id: 'removed', title: '学了么', included: true, excluded_dates: [today], schedule: { mode: 'daily' } },
    { id: 'scheduled', title: '早睡了么', included: true, schedule: { mode: 'daily' } },
    { id: 'hidden', title: '读了么', included: true, hidden: true }
  ]
  const p = page(manager, { todayMode: true })
  p.showProjects(projects)
  assert.deepEqual(p.data.sections[0].projects.map(item => item.id), ['excluded', 'removed'])
  const requests = []
  t.mock.method(api, 'request', async (path, method) => {
    requests.push([path, method])
    if (path.endsWith('/include-today')) {
      const id = path.split('/').at(-2)
      const project = projects.find(item => item.id === id)
      project.included_dates = [today]
      project.excluded_dates = []
      return { id, included_date: today }
    }
    return projects
  })
  global.wx = { showToast() {} }
  t.after(() => { delete global.wx })
  await p.updateProject(event('excluded', 'today'))
  await p.updateProject(event('removed', 'today'))
  assert.deepEqual(p.data.sections[0].projects, [])
  assert.equal(projects[0].included, false)
  assert.deepEqual(projects[0].schedule, { mode: 'weekly', weekdays: [1] })
  assert.equal(isPlannedOn(projects[0], shift(today, 1), undefined, today), false)
  assert.equal(p.data.addedCount, 2)
  assert.deepEqual(requests.filter(([, method]) => method), [
    ['/me/plan/projects/excluded/include-today', 'PUT'],
    ['/me/plan/projects/removed/include-today', 'PUT']
  ])
})

test('management excludes hidden projects from planning, including UID search results', () => {
  const hidden = { id: 'exercise', title: '练了么', included: true, hidden: true }
  const available = { id: 'reading', title: '读了么', included: false }
  const p = page(manager)
  p.showProjects([hidden, available])
  assert.deepEqual(p.data.projects, [available])
  assert.deepEqual(p.data.sections.flatMap(section => section.projects.map(item => item.id)), [available.id])
  p.setData({ uidMatchId: hidden.id })
  p.showProjects([hidden, available])
  assert.equal(p.data.sections.flatMap(section => section.projects).length, 0)
})
