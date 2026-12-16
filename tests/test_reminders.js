// 作者：DBAA-LCT｜订阅提醒回归测试
const assert = require('node:assert/strict')
const test = require('node:test')
const { dateKey, timeText, displayReminder } = require('../miniprogram/utils/reminders')
const apiPath = require.resolve('../miniprogram/api/request')
const api = { request: async () => ({}) }
require.cache[apiPath] = { id: apiPath, filename: apiPath, loaded: true, exports: api }
global.getApp = () => ({ ensureLogin: async () => {} })
let definition
global.Page = page => { definition = page }
require('../miniprogram/pages-account/reminders/reminders')
let reminderDefinition
global.Component = value => { reminderDefinition = value }
require('../miniprogram/components/reminder-button/index')
let scrubberDefinition
global.Component = value => { scrubberDefinition = value }
require('../miniprogram/components/time-scrubber/index')
function checkbox(data = {}) {
  return { ...reminderDefinition.methods, data: { ...reminderDefinition.data, projectId: 'exercise', userId: 'alice',
    templateId: 'template', ready: true, favorite: true, checkinId: 'checked-today', checked: false, ...data }, events: [],
    setData(patch) { Object.assign(this.data, patch) }, triggerEvent(name, detail) { this.events.push({ name, detail }) } }
}
function page() {
  const result = { ...definition, data: { ...definition.data, loading: false, enabled: true,
    projects: [{ id: 'exercise', title: '练了么' }], projectIndex: 0,
    date: '2026-11-04', time: '20:00', reminders: [] },
    setData(patch) { Object.assign(this.data, patch) }, templateId: 'template', storageKey: 'intent', initialProjectId: 'exercise' }
  result.now = () => new Date('2026-11-04T10:00:00+08:00')
  return result
}
const flush = () => new Promise(resolve => setImmediate(resolve))

test('the time ruler wraps across midnight and sends a minute-precise value to the reminder form', t => {
  let timestamp = 100
  t.mock.method(Date, 'now', () => timestamp)
  const view = page()
  const scrubber = {
    ...scrubberDefinition.methods,
    data: { ...scrubberDefinition.data, value: '23:59', disabled: false, reduceMotion: true },
    setData(patch) { Object.assign(this.data, patch) },
    triggerEvent(name, detail) {
      assert.equal(name, 'change')
      view.changeTime({ detail })
      this.data.value = detail.value
      this.syncTime(detail.value)
    }
  }
  scrubber.resetTime('23:59')
  assert.equal(scrubber.data.displayTime, '11:59')
  assert.equal(scrubber.data.period, 'PM')
  scrubber.startDrag({ touches: [{ identifier: 1, clientX: 100 }] })
  timestamp += 20
  scrubber.moveDrag({ touches: [{ identifier: 1, clientX: 98 }] })
  assert.equal(scrubber.data.time, '00:00')
  assert.equal(scrubber.data.displayTime, '12:00')
  assert.equal(scrubber.data.period, 'AM')
  assert.equal(view.data.time, '20:00')
  timestamp += 100
  scrubber.endDrag({ changedTouches: [{ identifier: 1 }] })
  assert.equal(view.data.time, '00:00')
  scrubber.pickTime({ detail: { value: '21:37' } })
  assert.equal(view.data.time, '21:37')
})

test('an explicit one-day reminder allows only its scheduled date before check-in', () => {
  const view = page()
  const card = { id: 'single', today_only: view.data.date }
  view.data.projects = [card]
  let prompts = 0
  global.wx = { requestSubscribeMessage() { prompts++ } }
  view.data.date = '2026-11-05'
  view.subscribe()
  view.data.date = card.today_only
  card.checked_today = true
  view.subscribe()
  assert.equal(prompts, 0)
  card.checked_today = false
  view.subscribe()
  assert.equal(prompts, 1)
})

test('reminder dates consistently use Beijing time across UTC midnight', () => {
  assert.equal(dateKey('2026-11-03T17:02:00Z'), '2026-11-04')
  assert.equal(timeText('2026-11-03T17:02:00Z'), '01:02')
  const row = displayReminder({ scheduled_at: '2026-11-03T17:02:00Z', status: 'pending' })
  assert.equal(row.when, '2026.11.04 01:02')
  assert.equal(row.cancellable, true)
  assert.equal(displayReminder({ ...row, status: 'sent' }).cancellable, false)
})

test('subscription is invoked synchronously from tap; denied permission creates no job', async () => {
  const view = page()
  let callback, calls = 0
  api.request = async () => { calls++; return {} }
  global.wx = { requestSubscribeMessage(options) { callback = options } }
  view.subscribe()
  assert.ok(callback, 'Must invoke subscription before leaving the tap handler')
  assert.equal(calls, 0)
  callback.success({ template: 'reject' })
  await flush()
  assert.equal(calls, 0)
  assert.equal(view.data.saving, false)
  assert.match(view.data.error, /未获得订阅授权/)
})

test('accepted subscription saves the exact scheduled time and does not ask again on retry', async () => {
  const view = page()
  let asks = 0, callback, persisted
  global.wx = { requestSubscribeMessage(options) { asks++; callback = options }, setStorageSync() {}, removeStorageSync() {} }
  api.request = async (path, method, data) => {
    assert.equal(path, '/me/reminders')
    assert.equal(method, 'POST')
    if (!persisted) { persisted = data; throw new Error('offline') }
    assert.deepEqual(data, persisted)
    return { ...data, id: 'one', project_title: '练了么', status: 'pending' }
  }
  view.subscribe()
  callback.success({ template: 'accept' })
  await flush()
  assert.equal(view.data.accepted, true)
  assert.match(view.data.error, /还未保存/)
  assert.equal(persisted.scheduled_at, '2026-11-04T12:00:00.000Z')
  await view.subscribe()
  assert.equal(asks, 1)
  assert.equal(view.data.accepted, false)
  assert.equal(view.data.reminders.length, 1)
  assert.match(view.data.success, /已设置/)
})

test('past times and existing daily reminders never consume a subscription', () => {
  const view = page()
  global.wx = { requestSubscribeMessage() { assert.fail('Must not request permission') } }
  view.data.time = '09:00'
  view.subscribe()
  assert.match(view.data.error, /至少一分钟/)
  view.data.time = '20:00'
  view.data.reminders = [{ project_id: 'exercise', date: '2026-11-04', active: true }]
  view.subscribe()
  assert.match(view.data.error, /当天已有提醒/)
})

test('subscription errors release the button without creating a reminder', () => {
  const view = page()
  global.wx = { requestSubscribeMessage(options) { options.fail({}) } }
  view.subscribe()
  assert.equal(view.data.saving, false)
  assert.equal(view.data.accepted, false)
  assert.match(view.data.error, /没有设置/)
})

test('load recovers a successful job whose save response was lost without re-subscribing', async () => {
  const view = page()
  const intent = { project_id: 'exercise', request_id: 'request-1234567890', scheduled_at: '2026-11-04T12:00:00Z' }
  let removed = false
  global.wx = { getStorageSync: () => intent, removeStorageSync() { removed = true } }
  api.request = async path => ({
    '/reminders/config': { template_id: 'template', enabled: true, server_time: '2026-11-04T02:00:00Z' },
    '/projects': [{ id: 'exercise', title: '练了么', favorite: true }],
    '/me/reminders?project_id=exercise': [{ ...intent, id: 'one', status: 'pending' }], '/me': { id: 'me' }
  })[path]
  await view.load()
  assert.equal(view.data.loading, false)
  assert.equal(view.data.accepted, false)
  assert.equal(view.acceptedIntent, null)
  assert.equal(view.data.reminders[0].id, 'one')
  assert.equal(removed, true)
})

test('the project shortcut selects its matching project before the first authorization', async () => {
  const view = page()
  view.data.projects = []
  view.initialProjectId = 'second'
  global.wx = { getStorageSync: () => null }
  api.request = async path => ({
    '/reminders/config': { template_id: 'template', enabled: true, server_time: '2026-11-04T02:00:00Z' },
    '/projects': [{ id: 'first', title: '练了么' }, { id: 'second', title: '读了么' }],
    '/me/reminders?project_id=second': [], '/me': { id: 'me' }
  })[path]
  await view.load()
  assert.equal(view.data.projects[view.data.projectIndex].id, 'second')
  assert.equal(view.data.projects.length, 1)
})

test('after check-in the checkbox requests permission immediately and lets the server derive tomorrow from its check-in', async () => {
  const entry = checkbox()
  const calls = [], prompts = []
  global.wx = { requestSubscribeMessage: options => prompts.push(options), setStorageSync() {}, removeStorageSync() {} }
  api.request = async (...args) => { calls.push(args); return { id: 'tomorrow', status: 'pending' } }
  entry.toggle(); entry.toggle()
  assert.equal(prompts.length, 1)
  assert.equal(calls.length, 0)
  prompts[0].success({ template: 'accept' })
  await flush()
  assert.equal(calls[0][0], '/me/reminders/after-checkin')
  assert.equal(calls[0][2].checkin_id, 'checked-today')
  assert.equal(calls[0][2].opt_in, true)
  assert.equal(calls[0][2].scheduled_at, undefined)
  assert.equal(entry.data.checked, true)
  assert.equal(entry.data.reminderId, 'tomorrow')
})

test('declined checkbox stays off, and unchecking cancels only the booked reminder without another permission request', async () => {
  const entry = checkbox(), prompts = [], calls = [], modals = []
  global.wx = { requestSubscribeMessage: options => prompts.push(options), showModal: options => modals.push(options), removeStorageSync() {} }
  api.request = async (...args) => { calls.push(args); return { ok: true } }
  entry.toggle()
  prompts[0].success({ template: 'reject' })
  assert.equal(entry.data.checked, false)
  assert.equal(calls.length, 0)
  entry.data.checked = true; entry.data.reminderId = 'only-this-card'
  await entry.toggle()
  assert.equal(calls.length, 0)
  modals[0].success({ confirm: false })
  assert.equal(entry.data.checked, true)
  entry.toggle()
  await modals[1].success({ confirm: true })
  assert.deepEqual(calls, [['/projects/exercise/reminder-choice', 'PUT', { enabled: false }]])
  assert.equal(entry.data.checked, false)
  assert.equal(prompts.length, 1)
})

test('a failed accepted checkbox save retries without a new popup', async () => {
  const entry = checkbox(), prompts = []
  global.wx = { requestSubscribeMessage: options => prompts.push(options), setStorageSync() {}, removeStorageSync() {} }
  api.request = async () => { throw new Error('offline') }
  entry.toggle(); prompts[0].success({ template: 'accept' }); await flush()
  assert.equal(entry.data.checked, false)
  assert.equal(entry.data.accepted, true)
  api.request = async () => ({ id: 'saved', status: 'pending' })
  await entry.toggle()
  assert.equal(prompts.length, 1)
  assert.equal(entry.data.checked, true)
})

test('before check-in selecting the checkbox saves a choice without requesting permission or booking a task', async () => {
  const entry = checkbox({ checkinId: '' }), calls = []
  global.wx = { requestSubscribeMessage() { assert.fail('Permission belongs to the later check-in tap') },
    showModal() { assert.fail('Before check-in deselection never needs confirmation') }, removeStorageSync() {} }
  api.request = async (...args) => { calls.push(args); return { enabled: true } }
  await entry.toggle()
  assert.deepEqual(calls, [['/projects/exercise/reminder-choice', 'PUT', { enabled: true }]])
  assert.equal(entry.data.checked, true)
  await entry.toggle()
  assert.equal(entry.data.checked, false)
  assert.deepEqual(calls[1], ['/projects/exercise/reminder-choice', 'PUT', { enabled: false }])
})

test('unfavorited controls are inert and the bell animation releases its timer', t => {
  const hidden = checkbox({ favorite: false })
  global.wx = { requestSubscribeMessage() { assert.fail('Unfavorited cards cannot subscribe') } }
  hidden.toggle()
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const entry = checkbox({ checked: true, checkinId: '' })
  entry.iconInitialized = true; entry.bellBooked = false
  entry.renderBellState(true, true, '')
  assert.equal(entry.data.ringing, false, 'An intention is not yet a booking')
  entry.renderBellState(true, true, 'booked-tomorrow')
  assert.equal(entry.data.ringing, true)
  t.mock.timers.tick(501)
  assert.equal(entry.data.ringing, false)
  assert.equal(entry.bellTimer, null)
  entry.renderBellState(true, true, 'booked-tomorrow')
  assert.equal(entry.data.ringing, false, 'Refreshing a saved booking does not ring again')
})

test('confirmed cancellation animates the bell off and repeated refreshes preserve the transition', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const entry = checkbox({ checked: true, reminderId: 'tomorrow' }), modals = []
  entry.iconInitialized = true; entry.bellBooked = true
  // Emulate native property observers for the real cancellation path.
  entry.setData = function (patch) {
    Object.assign(this.data, patch)
    if ('checked' in patch || 'reminderId' in patch) {
      this.renderBellState(this.data.checked, this.data.ready, this.data.reminderId)
    }
  }
  global.wx = { showModal: options => modals.push(options), removeStorageSync() {} }
  api.request = async () => ({ enabled: false })
  entry.toggle()
  modals[0].success({ confirm: false })
  assert.equal(entry.data.ringing, false, 'Keeping the reminder does not animate a cancellation')
  entry.toggle()
  await modals[1].success({ confirm: true })
  assert.equal(entry.data.bellMotion, 'off')
  assert.equal(entry.data.ringing, true)
  t.mock.timers.tick(200)
  const timer = entry.bellTimer
  entry.renderBellState(false, true, '')
  assert.equal(entry.bellTimer, timer)
  assert.equal(entry.data.bellMotion, 'off')
  t.mock.timers.tick(301)
  assert.equal(entry.data.ringing, false)
  assert.equal(entry.bellTimer, null)
  entry.renderBellState(true, true, 'rebooked')
  assert.equal(entry.data.bellMotion, 'on')
  t.mock.timers.tick(100)
  entry.renderBellState(false, true, '')
  assert.equal(entry.data.bellMotion, 'off', 'The opposite animation replaces an unfinished opening')
  t.mock.timers.tick(401)
  assert.equal(entry.data.ringing, true, 'The earlier animation timer cannot clear the newer one')
  t.mock.timers.tick(100)
  assert.equal(entry.data.ringing, false)
})

test('a project reminder page filters unrelated cards and uses a project-specific draft key', async () => {
  const view = page()
  let storageKey
  global.wx = { getStorageSync: key => { storageKey = key; return null } }
  api.request = async path => ({
    '/reminders/config': { template_id: 'template', enabled: true, server_time: '2026-11-04T02:00:00Z' },
    '/projects': [{ id: 'exercise' }, { id: 'other' }],
    '/me/reminders?project_id=exercise': [{ project_id: 'other', scheduled_at: '2026-11-04T12:00:00Z' }],
    '/me': { id: 'alice' }
  })[path]
  await view.load()
  assert.match(storageKey, /:alice:exercise$/)
  assert.deepEqual(view.data.projects.map(item => item.id), ['exercise'])
  assert.deepEqual(view.data.reminders, [])
})
