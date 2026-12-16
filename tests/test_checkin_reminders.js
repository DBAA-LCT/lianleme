// 作者：DBAA-LCT｜打卡提醒回归测试
const assert = require('node:assert/strict')
const test = require('node:test')
const { createCheckinReminders } = require('../miniprogram/services/checkin-reminders')
const instant = Date.parse('2026-11-03T12:00:00Z')
const settings = (changes = {}) => ({ enabled: true, template_id: 'template', user_id: 'alice',
  server_time: new Date(instant).toISOString(), projects: { exercise: { enabled: true, pending_dates: [] } }, ...changes })
const checkin = { id: 'checkin-1', project_id: 'exercise', user: { id: 'alice' } }
function fixture() {
  const storage = new Map(), prompts = [], requests = []
  const platform = { getStorageSync: key => storage.get(key), setStorageSync: (key, value) => storage.set(key, value),
    requestSubscribeMessage: options => prompts.push(options) }
  const api = { request: async (...args) => { requests.push(args); return { id: 'reminder', status: 'pending', scheduled_at: '2026-11-04T12:00:00Z' } } }
  const service = createCheckinReminders(api, { platform: () => platform, now: () => instant })
  service.configure(settings())
  return { service, api, platform, storage, prompts, requests }
}

test('the schedule summary counts upcoming bookings and finds the earliest one in Beijing time', () => {
  const { service } = fixture()
  const pending = [
    { date: '2026-11-05', scheduled_at: '2026-11-05T13:00:00Z' },
    { date: '2026-11-02', scheduled_at: '2026-11-02T12:00:00Z' },
    { date: '2026-11-04', scheduled_at: '2026-11-03T17:30:00Z' }
  ]
  service.configure(settings({ projects: { exercise: { enabled: true, pending } } }))
  const card = service.cardState('exercise')
  assert.equal(card.reminderCount, 2)
  assert.equal(card.reminderNext, '明天 01:30')
  assert.equal(service.cardState('other-card').reminderNext, '')
})

test('an open reminder editor refreshes at server time and stops when closed', t => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: instant - 60000 })
  const service = createCheckinReminders({})
  const pending = [
    { date: '2026-11-03', scheduled_at: '2026-11-03T12:01:00Z', status: 'pending' },
    { date: '2026-11-04', scheduled_at: '2026-11-04T00:00:00Z', status: 'pending' }
  ]
  service.configure(settings({ projects: { exercise: { enabled: true, pending } } }))
  const page = {
    ...require('../miniprogram/pages/spider-track-preview/reminder-editor'),
    visible: true, data: { reminderEditor: { id: 'exercise' } },
    setData(patch) { Object.assign(this.data, patch) },
    showProjects() {
      this.data.activeCard = [{ id: 'exercise', ...service.cardState('exercise') }]
      this.scheduleReminderRefresh()
    },
    prepareReminderRenewals: t.mock.fn()
  }
  page.showProjects()
  assert.equal(page.data.activeCard[0].reminderCount, 2)
  t.mock.timers.tick(60000)
  const card = page.data.activeCard[0]
  assert.equal(card.reminderCount, 1)
  assert.equal(card.reminderNext, '明天 08:00')
  assert.equal(card.reminderDue, '等待发送确认')
  assert.equal(page.prepareReminderRenewals.mock.callCount(), 1)
  pending[0].status = 'sending'
  assert.equal(service.cardState('exercise').reminderDue, '正在发送')
  page.closeReminderTime()
  t.mock.timers.tick(30000)
  assert.equal(page.prepareReminderRenewals.mock.callCount(), 1)
})

test('adding a reminder retries the same accepted subscription without prompting again', async t => {
  const { service, platform, prompts, storage } = fixture()
  let definition
  const originalPage = global.Page
  const originalWx = global.wx
  const originalGetApp = global.getApp
  t.after(() => Object.assign(global, { Page: originalPage, wx: originalWx, getApp: originalGetApp }))
  global.Page = page => { definition = page }
  global.wx = { ...platform, showToast() {}, removeStorageSync: key => storage.delete(key) }
  global.getApp = () => ({ globalData: { user: { id: 'alice' } } })
  require('../miniprogram/pages/spider-track-preview/index')
  const card = { id: 'exercise', favorite: true, ...service.cardState('exercise') }
  const page = { ...definition, visible: true, reminderRenewals: service, onReminderUpdated() {},
    data: { ...definition.data, activeCard: [card], activeId: card.id },
    setData(patch) {
      for (const [key, value] of Object.entries(patch)) {
        if (key === 'reminderEditor.retryAdd') this.data.reminderEditor.retryAdd = value
        else this.data[key] = value
      }
    } }
  const endpoint = require('../miniprogram/api/request')
  const request = t.mock.method(endpoint, 'request', async () => { throw new Error('offline') })
  page.toggleReminderTime({ detail: { id: card.id } })
  const first = page.addReminder()
  assert.equal(prompts.length, 1)
  assert.equal(request.mock.callCount(), 0)
  prompts[0].success({ template: 'accept' })
  await first
  assert.equal(page.data.reminderEditor.retryAdd, true)
  const args = request.mock.calls[0].arguments
  assert.equal(args[0], '/me/reminders/extend')
  request.mock.mockImplementation(async () => ({ reminders: [
    { id: 'added', status: 'pending', scheduled_at: '2026-11-04T12:00:00Z' }
  ] }))
  await page.addReminder()
  assert.equal(prompts.length, 1)
  assert.deepEqual(request.mock.calls[1].arguments, args)
  assert.equal(service.cardState('exercise').reminderCount, 1)
  assert.equal(page.data.reminderEditor.retryAdd, false)
})

test('the check-in gesture requests a quota synchronously but saves nothing until acceptance and success', async () => {
  const { service, prompts, requests } = fixture()
  const ticket = service.begin('exercise')
  assert.equal(prompts.length, 1)
  assert.equal(requests.length, 0)
  prompts[0].success({ template: 'accept' })
  assert.equal(requests.length, 0)
  const result = await service.afterCheckin(ticket, checkin)
  assert.equal(result.status, 'saved')
  assert.deepEqual(requests, [['/me/reminders/after-checkin', 'POST', { checkin_id: 'checkin-1' }]])
})

test('denied, unavailable or throwing subscription APIs cannot create a reminder', async () => {
  for (const failure of ['reject', 'fail', 'throw']) {
    const { service, prompts, platform, requests } = fixture()
    if (failure === 'throw') platform.requestSubscribeMessage = () => { throw new Error('unavailable') }
    const ticket = service.begin('exercise')
    if (failure === 'reject') prompts[0].success({ template: 'reject' })
    if (failure === 'fail') prompts[0].fail({})
    assert.equal((await service.afterCheckin(ticket, checkin)).status, 'declined')
    assert.deepEqual(requests, [])
  }
})

test('cards without opt-in and cards already scheduled tomorrow never prompt again', () => {
  const { service, prompts } = fixture()
  assert.equal(service.begin('other-card'), null)
  service.configure(settings({ projects: { exercise: { enabled: false, pending_dates: [] } } }))
  assert.equal(service.begin('exercise'), null)
  service.configure(settings({ projects: { exercise: { enabled: true, pending_dates: ['2026-11-04'] } } }))
  assert.ok(service.begin('exercise'))
  assert.deepEqual(prompts, [])
})

test('a saved always-allow choice still requests one new quota per check-in', async () => {
  const { service, platform, requests } = fixture()
  let count = 0
  platform.requestSubscribeMessage = options => { count++; options.success({ template: 'accept' }) }
  await service.afterCheckin(service.begin('exercise'), checkin)
  assert.equal(count, 1)
  assert.equal(requests.length, 1)
  const existing = service.begin('exercise')
  assert.ok(existing, 'Reuse the existing booking without a second authorization')
  assert.equal(count, 1)
  await service.afterCheckin(existing, { ...checkin, id: 'recreated-today' })
  assert.equal(requests.length, 2, 'Align the booking to the successful new check-in time')
  service.configure(settings())
  await service.afterCheckin(service.begin('exercise'), { ...checkin, id: 'next-day-checkin' })
  assert.equal(count, 2)
})

test('accepted saves survive a network failure and retry after reopening without another permission request', async () => {
  const { service, platform, api, storage, prompts, requests } = fixture()
  service.stageTime('exercise', 'alice', '20:00')
  assert.equal(service.cardState('exercise').reminderTime, '20:00')
  assert.deepEqual(requests, [])
  api.request = async (...args) => { requests.push(args); throw new Error('offline') }
  const ticket = service.begin('exercise')
  prompts[0].success({ template: 'accept' })
  assert.deepEqual(requests, [])
  assert.equal((await service.afterCheckin(ticket, checkin)).status, 'pending')
  const outboxKey = [...storage.keys()].find(key => key.startsWith('checkin-reminder-outbox:'))
  assert.equal(storage.get(outboxKey).length, 1)
  api.request = async (...args) => { requests.push(args); return { status: 'pending', scheduled_at: '2026-11-04T12:00:00Z' } }
  const reopened = createCheckinReminders(api, { platform: () => platform, now: () => instant })
  reopened.configure(settings())
  await reopened.retry()
  assert.equal(requests.length, 2)
  assert.deepEqual(requests[0], ['/me/reminders/after-checkin', 'POST', { checkin_id: checkin.id, time: '20:00' }])
  assert.deepEqual(requests[0], requests[1])
  assert.equal(prompts.length, 1)
  assert.equal(storage.get(outboxKey).length, 0)
  assert.equal(reopened.cardState('exercise').reminderAt, '20:00')
  assert.equal([...storage.values()].includes('20:00'), false)
})

test('cancelled or expired queued saves are dropped without sending or resubscribing', async () => {
  const { service, api, prompts, storage } = fixture()
  api.request = async () => { const error = new Error('cancelled'); error.statusCode = 409; throw error }
  const ticket = service.begin('exercise')
  prompts[0].success({ template: 'accept' })
  assert.equal((await service.afterCheckin(ticket, checkin)).status, 'expired')
  assert.equal([...storage.values()][0].length, 0)
})

test('a confirmed time edit after check-in supersedes an older offline draft', async () => {
  const { service, api, prompts, requests } = fixture()
  service.stageTime('exercise', 'alice', '19:00')
  api.request = async () => { throw new Error('offline') }
  const ticket = service.begin('exercise')
  prompts[0].success({ template: 'accept' })
  assert.equal((await service.afterCheckin(ticket, checkin)).status, 'pending')
  service.updateTime('exercise', 'alice', '20:00')
  api.request = async (...args) => {
    requests.push(args)
    return { id: 'reminder', status: 'pending', scheduled_at: '2026-11-04T12:00:00Z' }
  }
  await service.retry()
  assert.deepEqual(requests, [['/me/reminders/after-checkin', 'POST', { checkin_id: checkin.id }]])
  assert.equal(service.cardState('exercise').reminderAt, '20:00')
})

test('cancelling before an authorization callback prevents queuing or saving a deleted check-in', async () => {
  const { service, prompts, requests, storage } = fixture()
  const ticket = service.begin('exercise')
  service.updateChoice('exercise', false)
  prompts[0].success({ template: 'accept' })
  assert.equal((await service.afterCheckin(ticket, checkin)).status, 'cancelled')
  assert.deepEqual(requests, [])
  assert.equal([...storage.values()][0].length, 0)
})

test('an earlier save response cannot repaint a reminder after cancellation', async () => {
  const { service, prompts, api } = fixture()
  let finish
  api.request = () => new Promise(resolve => { finish = resolve })
  const ticket = service.begin('exercise')
  prompts[0].success({ template: 'accept' })
  const saving = service.afterCheckin(ticket, checkin)
  await new Promise(resolve => setImmediate(resolve))
  service.updateChoice('exercise', false)
  finish({ id: 'old-booking', status: 'pending', scheduled_at: '2026-11-04T12:00:00Z' })
  await saving
  assert.equal(service.cardState('exercise').reminderChecked, false)
  assert.equal(service.cardState('exercise').reminderId, '')
})

test('account changes and mismatched check-ins cannot use another person’s subscription', async () => {
  const { service, prompts, requests } = fixture()
  const ticket = service.begin('exercise')
  prompts[0].success({ template: 'accept' })
  assert.equal((await service.afterCheckin(ticket, { ...checkin, project_id: 'other' })).status, 'skipped')
  service.configure(settings({ user_id: 'bob' }))
  assert.equal((await service.afterCheckin(ticket, checkin)).status, 'other-account')
  await service.retry()
  assert.deepEqual(requests, [])
})

test('checkbox choice and tomorrow booking remain separate and cancellation disables future quota requests', () => {
  const { service } = fixture()
  assert.equal(service.cardState('new-card').reminderChecked, false)
  service.updateChoice('new-card', true)
  assert.equal(service.cardState('new-card').reminderChecked, true, 'A newly favorited card updates before config refresh')
  assert.equal(service.cardState('exercise').reminderChecked, true)
  assert.equal(service.cardState('exercise').reminderAt, '')
  service.configure(settings({ projects: { exercise: { enabled: true, pending_dates: ['2026-11-04'],
    pending: [{ id: 'tomorrow', date: '2026-11-04', scheduled_at: '2026-11-04T01:45:00Z' }] } } }))
  assert.equal(service.cardState('exercise').reminderChecked, true)
  assert.equal(service.cardState('exercise').reminderAt, '09:45')
  assert.equal(service.cardState('exercise').reminderId, 'tomorrow')
  service.updateChoice('exercise', false)
  assert.equal(service.cardState('exercise').reminderChecked, false)
  assert.equal(service.begin('exercise'), null)
})
