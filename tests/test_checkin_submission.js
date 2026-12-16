// 作者：DBAA-LCT｜打卡提交的重试、会话隔离与结果反馈回归
const test = require('node:test')
const assert = require('node:assert/strict')
const api = require('../miniprogram/api/request')
const werun = require('../miniprogram/utils/werun')
const {
  prepareCheckin,
  matchesFirstCheckin,
  completionPatch
} = require('../miniprogram/models/checkin')

test('a skip ignores stale timer fields and cannot be repeated', () => {
  const command = prepareCheckin(
    { id: 'run' },
    { skipped: true, skipReason: '休息', durationSeconds: 120 },
    '2026-12-16'
  )
  assert.deepEqual(command.body, { project_id: 'run', skip_reason: '休息' })
  const project = { id: 'run', checked_today: true, my_checkin: { skipped: true } }
  assert.equal(prepareCheckin(project, { repeat: true }, '2026-12-16'), null)
})

test('a conflict only confirms a matching first record on the same date', () => {
  const saved = { local_date: '2026-12-16', duration_seconds: 90 }
  const command = prepareCheckin({ id: 'run' }, { durationSeconds: 90 }, saved.local_date)
  assert.equal(matchesFirstCheckin(command, saved), true)
  assert.equal(matchesFirstCheckin(command, { ...saved, duration_seconds: 30 }), false)
  assert.equal(matchesFirstCheckin(command, { ...saved, skipped: true }), false)
  assert.equal(matchesFirstCheckin(command, { ...saved, local_date: '2026-12-15' }), false)
  assert.equal(matchesFirstCheckin({ ...command, repeat: true }, saved), false)
})

test('replaying a saved result replaces the record without duplicating its author', () => {
  const user = { id: 'me' }
  const original = { id: 'repeat', user }
  const project = { my_checkins: [original, { id: 'first' }], today_users: [user] }
  const saved = { ...original, werun_steps: 8000 }
  const patch = completionPatch(project, saved)
  assert.deepEqual(patch.my_checkins, [saved, { id: 'first' }])
  assert.deepEqual(patch.today_users, [user])
  assert.equal(project.my_checkins[0], original)
})

let today
global.Page = definition => {
  today = definition
}
require('../miniprogram/pages/spider-track-preview/index')
delete global.Page

function setup(t) {
  const app = { sessionVersion: 1, globalData: { user: { id: 'me' } } }
  global.getApp = () => app
  const storage = new Map()
  global.wx = {
    getStorageSync: key => storage.get(key),
    setStorageSync: (key, value) => storage.set(key, value),
    removeStorageSync: key => storage.delete(key),
    showToast() {}
  }
  t.after(() => {
    delete global.getApp
    delete global.wx
  })
  t.mock.method(Date, 'now', () => Date.parse('2026-12-16T09:00:00Z'))
  return app
}

function pageFor(project) {
  return {
    ...today,
    visible: true,
    data: { projects: [project], selectionDate: '2026-12-16' },
    setData(patch, done) {
      Object.assign(this.data, patch)
      done?.()
    },
    updateProject(id, patch) {
      this.data.projects = this.data.projects.map(item =>
        item.id === id ? { ...item, ...patch } : item
      )
    }
  }
}

test('a timed repeat reuses its id across a timeout and a new page, but clears it after rejection', async t => {
  setup(t)
  const project = { id: 'run', checked_today: true, my_checkin: { id: 'first' } }
  const tap = {
    detail: { id: 'run', repeat: true, durationSeconds: 90, timedEndedAt: '2026-12-16T08:59:30Z' }
  }
  const requests = []
  const responses = [408, 422]
  t.mock.method(api, 'request', async (_path, _method, body) => {
    requests.push(body)
    const statusCode = responses.shift()
    if (statusCode) throw Object.assign(new Error('failed'), { statusCode })
    return { id: 'retry', duration_seconds: 90 }
  })
  await pageFor(project).checkIn(tap)
  const reopened = pageFor(project)
  await reopened.checkIn(tap)
  await reopened.checkIn(tap)
  assert.equal(requests.length, 3)
  assert.ok(requests[0].repeat_request_id)
  assert.deepEqual(requests[0], requests[1])
  assert.notEqual(requests[1].repeat_request_id, requests[2].repeat_request_id)
  assert.equal(requests[2].repeat_date, '2026-12-16')
  assert.equal(requests[2].timed_ended_at, tap.detail.timedEndedAt)
  assert.deepEqual(
    reopened.data.projects[0].my_checkins.map(row => row.id),
    ['retry', 'first']
  )
})

test('an older success does not erase a different timed retry awaiting confirmation', async t => {
  setup(t)
  const project = { id: 'run', checked_today: true, my_checkin: { id: 'first' } }
  const timed = timedEndedAt => ({
    detail: { id: project.id, repeat: true, durationSeconds: 90, timedEndedAt }
  })
  const reply = Promise.withResolvers()
  const attempts = []
  t.mock.method(api, 'request', async (_path, _method, body) => {
    attempts.push(body.repeat_request_id)
    if (attempts.length === 1) return reply.promise
    if (attempts.length === 2) throw new Error('response lost')
    return { id: 'newer' }
  })
  const original = pageFor(project).checkIn(timed('2026-12-16T08:55:00Z'))
  const next = timed('2026-12-16T08:58:00Z')
  await pageFor(project).checkIn(next)
  reply.resolve({ id: 'older' })
  await original
  await pageFor(project).checkIn(next)
  assert.notEqual(attempts[0], attempts[1])
  assert.equal(attempts[1], attempts[2])
})

test('an account switch during WeRun consent prevents submission with the new session', async t => {
  const app = setup(t)
  const page = pageFor({ id: 'run', werun_enabled: true })
  const steps = Promise.withResolvers()
  t.mock.method(werun, 'capture', () => steps.promise)
  const request = t.mock.method(api, 'request', async () => ({ id: 'unexpected' }))
  const pending = page.checkIn({ detail: { id: 'run' } })
  app.sessionVersion++
  steps.resolve({})
  await pending
  assert.equal(request.mock.callCount(), 0)
  assert.equal(page.data.actionBusy, false)
})

test('a late response cannot update the new account or book a reminder', async t => {
  const app = setup(t)
  const page = pageFor({ id: 'run' })
  const reply = Promise.withResolvers()
  t.mock.method(api, 'request', () => reply.promise)
  page.reminderTickets = { run: {} }
  page.reminderRenewals = { afterCheckin: t.mock.fn(async () => ({ status: 'saved' })) }
  const pending = page.checkIn({ detail: { id: 'run' } })
  app.sessionVersion++
  reply.resolve({ id: 'old-record' })
  await pending
  assert.equal(page.reminderRenewals.afterCheckin.mock.callCount(), 0)
  assert.equal(page.data.projects[0].my_checkin, undefined)
  assert.equal(page.data.actionBusy, false)
})

test('an old undo response cannot remove a record or draft in the next session', async t => {
  const app = setup(t)
  const project = { id: 'run', checked_today: true, my_checkin: { id: 'entry' } }
  const page = pageFor(project)
  page.modalDrafts = { entry: 'new draft' }
  const reply = Promise.withResolvers()
  t.mock.method(api, 'request', () => reply.promise)
  const pending = page.cancelTodayCheckin(project)
  app.sessionVersion++
  reply.resolve()
  await pending
  assert.equal(page.modalDrafts.entry, 'new draft')
  assert.equal(page.data.projects[0].my_checkin.id, 'entry')
})

test('the card updates before the animation ends and hiding the page suppresses prompts', async t => {
  setup(t)
  global.wx.getWindowInfo = () => ({})
  const page = pageFor({ id: 'run' })
  page.showCheckinPrompt = t.mock.fn()
  t.mock.method(api, 'request', async () => ({ id: 'saved' }))
  const pending = page.checkIn({ detail: { id: 'run' } })
  await new Promise(setImmediate)
  assert.equal(page.data.projects[0].my_checkin.id, 'saved')
  assert.equal(page.data.actionBusy, true)
  page.visible = false
  page.finishCheckinFeedback({ detail: { id: 'run' } })
  await pending
  assert.equal(page.showCheckinPrompt.mock.callCount(), 0)
  assert.equal(page.data.actionBusy, false)
  assert.equal(page.finishTimer, null)
})
