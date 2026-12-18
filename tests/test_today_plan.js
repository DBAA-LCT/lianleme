// 作者：DBAA-LCT｜今日计划回归测试
// 这些用例覆盖分享、组队、话题等社交能力：测试期间打开社交开关，个人模式用例见 test_personal_mode.js。
require('../miniprogram/config').SOCIAL_ENABLED = true
const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const test = require('node:test')
const api = require('../miniprogram/api/request')
const { beijingTodayKey, checkinTimeRange } = require('../miniprogram/utils/habit-calendar')
const { habitMetrics, monthlyTimeChart } = require('../miniprogram/pages-history/habit-detail/habit-metrics')
const app = { globalData: { user: { id: 'me' } }, ensureLogin: async () => {} }
global.getApp = () => app
let definition
global.Page = value => { definition = value }
require('../miniprogram/pages/spider-track-preview/index')
const makePage = (data = {}) => ({ ...definition, data: { ...definition.data, ...data },
  visible: true,
  setData(patch, callback) { Object.assign(this.data, patch); callback?.() } })
const home = definition
require('../miniprogram/pages-projects/plan-manager/index')
const manager = definition
definition = home
let momentPost
global.Component = value => { momentPost = value }
require('../miniprogram/components/moment-post/index')

test('the entire Today update card links to release history', () => {
  const page = makePage()
  const { version, date, title } = page.data.latestRelease

  assert.equal(version, require('../miniprogram/utils/release-notes-version'))
  const [latest] = require('../miniprogram/pages-account/release-notes/releases')
  assert.deepEqual(latest, { series: version.split('.').slice(0, 2).join('.'), version, date, title })

  const template = readFileSync(require.resolve('../miniprogram/pages/spider-track-preview/index.wxml'), 'utf8')
  const card = template.match(/<navigator class="today-release-card"[^>]*>[\s\S]*?<\/navigator>/)?.[0]
  assert.ok(card)
  assert.ok(card.includes('url="/pages-account/release-notes/index"'))
  assert.ok(card.includes('{{latestRelease.title}}'))
  assert.ok(card.includes('class="today-release-cta"'))
  assert.doesNotMatch(card.slice(card.indexOf('>') + 1), /<(?:button|navigator)\b/)
})

test('a topic note stays editable without an effective check-in but requires one to share', async t => {
  const day = beijingTodayKey()
  const card = { id: 'exercise', visibility: 'public' }
  const note = { id: 'topic-note', kind: 'topic', local_date: day, note_revision: 'revision',
    topic: { local_date: day, content: 'Question' }, user: { id: 'me' }, image_urls: [] }
  const page = makePage({ feedProject: card, projects: [card] })
  global.wx = {}
  t.mock.method(api, 'request', async path => path.includes('/checkins') ? [note] : note.topic)

  for (const records of [
    [{ id: 'first', skipped: false }, { id: 'repeat', skipped: false }],
    [{ id: 'repeat', skipped: false }],
    [],
    [{ id: 'skip', skipped: true }]
  ]) {
    page.data.projects = [{ ...card, my_checkins: records }]
    await page.loadDrawer()
    assert.equal(page.data.canShareTopicNote, records.some(record => !record.skipped))
    assert.equal(page.data.canWriteTopicNote, true)
    assert.equal(page.data.feedPosts[0].isTodayMine, true)
  }
})

for (const checkedToday of [false, true]) {
  test(`Today ${checkedToday ? 'saves the reminder time after check-in' : 'stages the reminder time before check-in'} without subscribing`, async t => {
    const { createCheckinReminders } = require('../miniprogram/services/checkin-reminders')
    global.wx = { requestSubscribeMessage() { assert.fail('Editing the time must not request a subscription') } }
    const card = { id: 'exercise', title: '练了么', favorite: true, checked_today: checkedToday }
    const today = makePage({ activeId: card.id, activeCard: [card], projects: [card] })
    const setData = today.setData
    today.setData = function (patch, callback) {
      for (const key of ['time', 'saving']) {
        if ('reminderEditor.' + key in patch) this.data.reminderEditor[key] = patch['reminderEditor.' + key]
      }
      setData.call(this, patch, callback)
    }
    const serverTime = '2026-11-23T02:00:00Z'
    const reminder = checkedToday
      ? { id: 'booking', date: '2026-11-24', scheduled_at: '2026-11-24T11:30:00Z', status: 'pending' }
      : null
    today.reminderRenewals = createCheckinReminders(api, { now: () => Date.parse(serverTime) })
    today.reminderRenewals.configure({
      enabled: true, user_id: 'me', template_id: 'template', server_time: serverTime,
      projects: { exercise: { enabled: checkedToday, time: '19:30', pending: reminder ? [reminder] : [] } }
    })
    today.showProjects([card])
    const request = t.mock.method(api, 'request', async (path, method, data) => {
      assert.ok(checkedToday, 'An unfinished project must not submit its draft')
      assert.deepEqual([path, method, data], ['/projects/exercise/reminder-time', 'PUT', { time: '21:37' }])
      return { time: data.time, reminder: reminder ? { ...reminder, scheduled_at: '2026-11-24T13:37:00Z' } : null }
    })
    const tap = { detail: { id: card.id } }
    today.toggleReminderTime(tap)
    assert.equal(today.data.reminderEditor.time, '19:30')
    assert.equal(today.data.reminderEditor.manage, checkedToday)
    today.changeReminderTime({ detail: { value: '21:37' } })
    assert.equal(request.mock.callCount(), 0)
    await today.saveReminderTime()
    assert.equal(request.mock.callCount(), checkedToday ? 1 : 0)
    assert.equal(today.data.reminderEditor, null)
    assert.equal(today.data.activeCard[0].reminderTime, '21:37')
    assert.equal(today.data.activeCard[0].reminderAt, checkedToday ? '21:37' : '')
    assert.equal(today.data.activeCard[0].reminderChecked, checkedToday)
  })
}

test('adding a subscription after a cold start authorizes in the tap and saves without visiting the profile page', async t => {
  const card = { id: 'exercise', favorite: true, reminderReady: true, reminderTemplate: 'template', reminderUser: 'me' }
  const page = makePage({ activeCard: [card], reminderEditor: { id: card.id, time: '19:30' } })
  const calls = []
  const reminder = { id: 'booking', status: 'pending' }
  const coldApp = { globalData: { token: 'cached-token', user: null }, async getProfile() {
    calls.push('profile')
    return { id: 'me' }
  } }
  t.mock.method(global, 'getApp', () => coldApp)
  global.wx = { requestSubscribeMessage({ tmplIds, success }) {
    assert.deepEqual(tmplIds, ['template'])
    calls.push('authorize')
    success({ template: 'accept' })
  }, showToast({ title }) { calls.push(title) } }
  t.mock.method(api, 'request', async (path, method, body) => {
    assert.deepEqual([path, method, body.project_id, body.time], ['/me/reminders/extend', 'POST', card.id, '19:30'])
    calls.push('save')
    return { reminders: [reminder] }
  })
  page.reminderRenewals = { cardState: () => ({ reminderUser: 'me' }), updateTime() {} }
  t.mock.method(page, 'onReminderUpdated', () => {})

  const saving = page.addReminder()
  assert.deepEqual(calls, ['authorize'])
  await saving
  assert.deepEqual(calls, ['authorize', 'profile', 'save', '已增加 1 次提醒'])
  assert.equal(page.data.reminderAdding, false)
})

test('after check-in the bell opens the time editor and subscription management together', () => {
  const card = { id: 'exercise', favorite: true, checked_today: true, reminderChecked: true, reminderTime: '18:14' }
  const today = makePage({ activeId: card.id, activeCard: [card] })
  const actions = []
  today.selectComponent = selector => {
    assert.equal(selector, '#current-project-card')
    return { toggleManagedReminder(id) { actions.push(id) } }
  }
  const tap = { detail: { id: card.id } }
  today.toggleReminderTime(tap)
  assert.deepEqual(today.data.reminderEditor, { id: card.id, manage: true, time: '18:14', saving: false })
  assert.deepEqual(actions, [])
  today.toggleManagedReminder()
  assert.deepEqual(actions, [card.id])
  today.closeReminderTime()
  assert.equal(today.data.reminderEditor, null)
  assert.equal(today.data.activeCard[0].reminderTime, '18:14')
  today.toggleReminderTime(tap)
  today.toggleReminderTime(tap)
  assert.equal(today.data.reminderEditor, null)
  assert.deepEqual(actions, [card.id])
})

test('the reminder picker defaults to fifteen minutes before the effective start of today’s schedule', async t => {
  global.wx = { getStorageSync: () => [], showToast() {} }
  const date = beijingTodayKey()
  const project = { id: 'exercise', included: true, schedule: { start_time: '09:00' },
    day_times: { [date]: { start_time: '08:05' } } }
  const card = { id: project.id, favorite: true }
  t.mock.method(api, 'request', async path => path === '/projects' ? [card] : [project])
  const page = makePage()
  await page.load()
  assert.equal(page.data.activeCard[0].reminderTime, '07:50')
  page.toggleReminderTime({ detail: { id: card.id } })
  assert.equal(page.data.reminderEditor.time, '07:50')
})

test('a repeat retries with the same submission and can be undone independently', async t => {
  const date = beijingTodayKey()
  const first = { id: 'first', user: { id: 'me' }, created_at: date + 'T08:00:00+08:00' }
  const second = { ...first, id: 'second', local_date: date, created_at: date + 'T09:00:00+08:00' }
  const card = { id: 'exercise', checked_today: true, my_checkin: first, my_checkins: [first], today_users: [first.user] }
  const page = makePage({ selectionDate: date })
  global.wx = {
    showToast() {},
    showModal: ({ success }) => success({ confirm: true }),
  }
  const attempts = []
  t.mock.method(api, 'request', async (path, method, body) => {
    if (method === 'DELETE') {
      assert.equal(path, '/checkins/second')
      return
    }
    assert.equal(path, '/checkins')
    attempts.push(body)
    if (attempts.length === 1) throw new Error('response lost')
    return second
  })
  page.showProjects([card])
  const tap = { detail: { id: card.id, repeat: true } }
  await page.checkIn(tap)
  await page.checkIn(tap)
  assert.deepEqual(attempts[0], attempts[1])
  assert.equal(attempts[1].repeat_date, date)
  assert.match(attempts[1].repeat_request_id, /^[a-z0-9-]{16,80}$/)
  assert.deepEqual(page.data.activeCard[0].my_checkins.map(item => item.id), ['second', 'first'])
  page.editNote()
  assert.equal(page.data.noteEditor.id, first.id)
  page.closeNoteEditor()
  page.openCheckinRecords({ detail: { id: card.id } })
  await page.cancelCheckinRecord({ currentTarget: { dataset: { id: second.id } } })
  assert.equal(page.data.activeCard[0].my_checkin.id, first.id)
  assert.equal(page.data.activeCard[0].checked_today, true)
  assert.deepEqual(page.data.activeCard[0].today_users, [first.user])
})

test('new accounts see a playable guide on Today and can exit without posting data', async t => {
  const { readCheckinGuide, saveCheckinGuide } = require('../miniprogram/utils/checkin-guide')
  const storage = new Map()
  const navigation = []
  const vibrations = []
  global.wx = {
    getStorageSync: key => storage.get(key),
    setStorageSync: (key, value) => storage.set(key, value),
    removeStorageSync: key => storage.delete(key),
    switchTab: ({ url }) => navigation.push(url),
    navigateTo: ({ url, success }) => { navigation.push(url); success?.() },
    showModal: ({ success }) => success({ confirm: true }),
    showToast() {},
    vibrateShort: ({ type }) => vibrations.push(type)
  }
  let projects = []
  const request = t.mock.method(api, 'request', async (path, method) => {
    assert.equal(method, undefined)
    assert.ok(path === '/me/plan/projects' || path === '/projects')
    return projects
  })
  const today = makePage()
  today.getTabBar = () => null
  await today.load()
  assert.equal(today.data.guide.stage, 'added')
  assert.equal(today.data.activeId, 'checkin-guide')
  const planner = { ...manager, data: { ...manager.data }, setData: today.setData }
  const { id } = today.data.activeCard[0]
  assert.equal(today.data.activeCard[0].today_users.length, 2)
  const beforeCheckin = request.mock.callCount()
  await today.checkIn({ detail: { id, skipped: true } })
  assert.equal(today.data.activeCard[0].my_checkin.skipped, true)
  assert.equal(today.data.activeCard[0].today_users.length, 2)
  assert.equal(today.data.guide.stage, 'added')
  await today.cancelTodayCheckin(today.data.activeCard[0])
  assert.equal(today.data.activeCard[0].checked_today, false)
  vibrations.length = 0
  await today.checkIn({ detail: { id } })
  assert.deepEqual(vibrations, ['light'])
  assert.equal(today.data.activeCard[0].checked_today, true)
  assert.equal(today.data.guide.stage, 'checked')
  await today.openFeed({ detail: { id } })
  assert.equal(today.data.guide.stage, 'viewed')
  assert.deepEqual(today.data.feedPosts.map(post => post.user.id), ['guide-xiaolian', 'guide-anan'])

  const sampleId = today.data.feedPosts[0].id
  saveCheckinGuide(app.globalData.user.id, { ...today.data.guide, likes: { [sampleId]: true } })
  await today.loadDrawer()
  assert.equal(today.data.feedPosts[0].my_reaction, 'heart')
  const post = { ...momentPost.methods, data: { ...momentPost.data, post: today.data.feedPosts[0], allowLike: true },
    setData: today.setData, triggerEvent: (_, detail) => today.onDrawerReaction({ detail }) }
  const sample = today.data.feedPosts[0]
  momentPost.observers['post.my_reaction, post.reaction_counts'].call(post, sample.my_reaction, sample.reaction_counts)
  await post.saveReaction({ detail: { key: 'clap' } })
  assert.equal(post.data.reaction.counts.clap, 1)
  assert.equal(today.data.feedPosts[0].my_reaction, 'clap')
  await today.loadDrawer()
  assert.equal(today.data.feedPosts[0].my_reaction, 'clap')
  assert.equal(request.mock.callCount(), beforeCheckin)
  assert.equal(readCheckinGuide('someone-else').stage, 'available')

  today.openCreateProject()
  assert.equal(navigation.at(-1), '/pages-projects/create/create?from=today')
  assert.equal(today.data.feedOpen, false)
  projects = [{ id: 'real', title: '读了么', included: true }]
  await today.load()
  assert.equal(today.data.guide, null)
  assert.deepEqual(today.data.projects.map(item => item.id), ['real'])
  projects = []
  await today.load()
  await today.openFeed({ detail: { id } })
  today.openGuideManagement()
  assert.equal(navigation.at(-1), '/pages-projects/plan-manager/index')
  assert.equal(today.data.feedOpen, false)
  await planner.load()
  assert.equal(planner.data.guide.stage, 'viewed')
  planner.exitGuideProject()
  assert.equal(planner.data.guide, null)
  await today.load()
  assert.equal(today.data.activeId, '')
  assert.equal(readCheckinGuide(app.globalData.user.id), null)
  projects = [{ id: 'real', title: '读了么', included: true }]
  await today.load()
  assert.equal(today.data.guide, null)
  assert.deepEqual(today.data.projects.map(item => item.id), ['real'])
})

test('Today includes unjoined public projects by default and respects individual exclusions', async t => {
  const previousWx = global.wx
  global.wx = { getStorageSync() {} }
  t.after(() => { global.wx = previousWx })
  const today = beijingTodayKey()
  const publicWork = { id: 'work', title: '上班了么', visibility: 'public', is_project_member: false }
  const suggested = { id: 'study', title: '学了么', visibility: 'public', starter_mode: 'timer', is_project_member: false }
  let projects = [publicWork, suggested]
  t.mock.method(api, 'request', async () => projects)
  const page = makePage()
  await page.load()
  assert.deepEqual(page.data.projects.map(item => item.id), ['work', 'study'])
  assert.equal(page.data.guide, null)

  projects = [{ id: 'mine', title: '读了么', included: true }, publicWork, suggested]
  await page.load()
  assert.deepEqual(page.data.projects.map(item => item.id), ['mine', 'work', 'study'])

  projects = [{ ...publicWork, hidden: true }, { ...suggested, excluded_dates: [today] }]
  await page.load()
  assert.deepEqual(page.data.projects, [])
  assert.equal(page.data.guide, null)
})

test('timed notes show the measured range rather than the later submission time', () => {
  const record = { created_at: '2026-11-18T07:12:00Z', timed_ended_at: '2026-11-18T07:09:10Z', duration_seconds: 420 }
  assert.equal(checkinTimeRange(record), '15:02–15:09')
  assert.equal(checkinTimeRange({ ...record, duration_seconds: 8 }), '15:09:02–15:09:10')
  assert.equal(checkinTimeRange({ ...record, duration_seconds: null }), '15:12')
  assert.equal(checkinTimeRange({ created_at: '2026-11-18T16:04:00Z', duration_seconds: 360 }), '11月18日 23:58–00:04')
})

test('finishing a timer freezes elapsed seconds across retries until the check-in is saved', async t => {
  const now = Date.now()
  const page = makePage({ activeCard: [{ id: 'habit' }], checkinTimer: { id: 'habit', startedAt: now - 65000 } })
  const clock = t.mock.method(Date, 'now', () => now)
  const attempts = []
  page.checkIn = async event => attempts.push(event.detail)
  await page.finishTimedCheckin()
  clock.mock.mockImplementation(() => now + 5000)
  await page.finishTimedCheckin()
  assert.equal(attempts[0].durationSeconds, 65)
  assert.deepEqual(attempts[0], attempts[1])
  page.onTimedCheckinSaved('habit')
  assert.equal(page.data.checkinTimer, null)
})

for (const skipped of [false, true]) {
  test(`first ${skipped ? 'skip' : 'check-in'} conflict reads the server record back`, async t => {
    const date = beijingTodayKey()
    const card = { id: 'read', checked_today: false }
    const saved = { id: 'saved', local_date: date, skipped }
    const page = makePage({ selectionDate: date })
    global.wx = { getStorageSync() {}, showToast() {} }
    page.showProjects([card], date)
    const requests = []
    t.mock.method(api, 'request', async (path, method) => {
      requests.push(path)
      if (method === 'POST') throw Object.assign(new Error('conflict'), { statusCode: 409 })
      if (path === '/projects') return [{ ...card, checked_today: true, my_checkin: saved, my_checkins: [saved] }]
      return [{ id: card.id, included: true }]
    })
    await page.checkIn({ detail: { id: card.id, skipped } })
    assert.ok(requests.includes('/projects'))
    assert.equal(page.data.activeCard[0].my_checkin.id, saved.id)
    assert.equal(page.data.activeCard[0].my_checkin.skipped, skipped)
  })
}

test('overnight repeat timing becomes the first check-in on its end date and retries the same duration', async t => {
  const now = Date.parse('2026-12-02T00:10:00+08:00')
  const timer = { id: 'read', repeat: true, startedAt: now - 20 * 60000 }
  const page = makePage({ checkinTimer: timer, activeCard: [{ id: timer.id, checked_today: false }] })
  t.mock.method(Date, 'now', () => now)
  const checkin = t.mock.method(page, 'checkIn', async () => {})
  await page.finishTimedCheckin()
  await page.finishTimedCheckin()
  const detail = checkin.mock.calls[0].arguments[0].detail
  assert.equal(detail.durationSeconds, 1200)
  assert.equal(detail.timedDate, '2026-12-02')
  assert.equal(detail.repeat, undefined)
  assert.deepEqual(checkin.mock.calls[1].arguments[0].detail, detail)
})

for (const confirm of [true, false]) {
  test(`reminder to an unplanned project ${confirm ? 'adds and selects it on confirmation' : 'keeps the schedule on cancellation'}`, async t => {
    const date = beijingTodayKey()
    const card = { id: 'read', title: '阅读了么' }
    const page = makePage()
    page.requestedPlanProjectId = page.reminderProjectId = card.id
    let added = false
    global.wx = { getStorageSync() {}, showModal: ({ success }) => success({ confirm }) }
    t.mock.method(api, 'request', async (path, method) => {
      if (path === '/projects') return [card]
      if (path === '/me/plan/projects') return [{ ...card, is_project_member: true, excluded_dates: added ? [] : [date] }]
      assert.deepEqual([path, method], ['/me/plan/projects/read/include-today', 'PUT'])
      added = true
    })
    await page.load()
    assert.equal(added, confirm)
    assert.equal(page.data.activeId, confirm ? card.id : '')
  })
}

test('a today-only card cannot request renewal, add another subscription or open its renewal editor', async () => {
  const card = { id: 'once', today_only: beijingTodayKey(), favorite: true, reminderReady: true }
  const page = makePage({ activeCard: [card], activeId: card.id, projects: [card] })
  page.reminderRenewals = { begin: () => assert.fail('requested next-day renewal') }
  global.wx = { requestSubscribeMessage: () => assert.fail('requested authorization') }
  const event = { detail: { id: card.id } }
  page.toggleReminderTime(event)
  assert.equal(page.data.reminderEditor, null)
  page.prepareCheckinReminder(event)
  page.data.reminderEditor = { id: card.id }
  await page.addReminder()
})

test('an overnight timer on a rest day can rejoin today without losing its start time', async t => {
  const date = beijingTodayKey()
  const timer = { id: 'read', repeat: true, startedAt: Date.parse(date + 'T00:00:00+08:00') - 60000 }
  const card = { id: timer.id, title: '阅读了么' }
  let added = false
  const page = makePage({ checkinTimer: timer })
  page.timerStorageKey = 'checkin-timer:me'
  global.wx = { getStorageSync() {}, showModal: ({ success }) => success({ confirm: true }) }
  t.mock.method(api, 'request', async path => {
    if (path === '/projects') return [card]
    if (path === '/me/plan/projects') return [{ ...card, is_project_member: true, excluded_dates: added ? [] : [date] }]
    assert.equal(path, '/me/plan/projects/read/include-today')
    added = true
  })
  t.after(() => page.pauseTimerClock())
  await page.load()
  assert.equal(added, false)
  assert.equal(page.data.canResumeOutsideTimer, true)
  await page.resumeOutsideTimer()
  assert.equal(page.data.activeId, card.id)
  assert.equal(page.data.checkinTimer.startedAt, timer.startedAt)
})

test('monthly time chart shows twelve months from the selected year with proportional bars', () => {
  const chart = monthlyTimeChart({ '2026-01': 1800, '2026-03': 3600, '2025-01': 7200 }, 2026)
  assert.equal(chart.months.length, 12)
  assert.equal(chart.total, '1 小时 30 分钟')
  assert.equal(chart.months[0].height * 2, chart.months[2].height)
  assert.equal(chart.months[1].height, 0)
})

test('today sums the timed records toward a personal daily goal and updates on undo', async t => {
  const date = beijingTodayKey()
  const page = makePage({ selectionDate: date })
  global.wx = { showModal: ({ success }) => success({ confirm: true }), showToast() {} }
  t.mock.method(api, 'request', async () => {})
  const first = { id: 'first', duration_seconds: 3600, local_date: date }
  const second = { ...first, id: 'second' }
  const ordinary = { id: 'ordinary', local_date: date }
  const skipped = { id: 'skipped', duration_seconds: 3000, skipped: true, local_date: date }
  const old = { id: 'old', duration_seconds: 3600, local_date: '2000-01-01' }
  const show = (record, records) => page.showProjects([
    { id: 'learning', checked_today: true, my_checkin: record, my_checkins: records, duration_goal_minutes: 120 }
  ], date)
  show(first, [first, ordinary, skipped, old])
  assert.deepEqual(page.data.activeCard[0].goalProgress, { elapsed: '1 小时', target: '2 小时', percent: 50 })
  show(second, [second, first])
  assert.equal(page.data.activeCard[0].goalProgress.percent, 100)
  page.openCheckinRecords({ detail: { id: 'learning' } })
  await page.cancelCheckinRecord({ currentTarget: { dataset: { id: second.id } } })
  assert.equal(page.data.activeCard[0].goalProgress.percent, 50)
})

test('undoing a timed check-in clears the duration from both the card and the queue', async t => {
  global.wx = {}
  const item = { id: 'habit', checked_today: true, my_checkin: { id: 'record', duration_seconds: 65 } }
  const page = makePage()
  page.showProjects([item], beijingTodayKey())
  assert.equal(page.data.activeCard[0].durationText, '00:01:05')
  const request = t.mock.method(api, 'request', async () => {})
  await page.cancelTodayCheckin(item)
  assert.deepEqual(request.mock.calls[0].arguments, ['/checkins/record', 'DELETE'])
  assert.equal(page.data.activeCard[0].durationText, '')
  assert.equal(page.data.projects[0].my_checkin, null)
})

test('today uses the same dated plan as the planner, independent of favorite status', async t => {
  global.wx = { getStorageSync: () => [], showToast() {} }
  const today = beijingTodayKey()
  const projects = [
    { id: 'scheduled', included: true },
    { id: 'favorite-rest', included: false },
    { id: 'temporary', included: false, included_dates: [today] },
    { id: 'removed', included: true, excluded_dates: [today] },
    { id: 'hidden', included: true, hidden: true }
  ]
  const cards = projects.map(p => ({ ...p, title: p.id, favorite: p.id !== 'scheduled', today_users: [] }))
  t.mock.method(api, 'request', async path => path === '/projects' ? cards : projects)
  const page = makePage()
  await page.load()
  assert.equal(page.data.loadError, false)
  assert.deepEqual(new Set(page.data.projects.map(p => p.id)), new Set(['scheduled', 'temporary']))
  assert.equal(page.data.selectionDate, today)
})

test('a failed plan fetch keeps the previous list visible with retry state', async t => {
  global.wx = { getStorageSync: () => [] }
  t.mock.method(api, 'request', async path => {
    if (path === '/me/plan/projects') throw new Error('offline')
    return [{ id: 'unrelated', favorite: true }]
  })
  const page = makePage({ projects: [{ id: 'previous' }] })
  await page.load()
  assert.equal(page.data.loadError, true)
  assert.deepEqual(page.data.projects.map(p => p.id), ['previous'])
  assert.equal(page.data.refreshing, false)
})

test('a rest day can reveal shared projects and open their Today feed without scheduling them', async t => {
  global.wx = { getStorageSync: () => [] }
  const today = beijingTodayKey()
  const project = { id: 'work', title: '上班了么', visibility: 'friends', excluded_dates: [today] }
  const request = t.mock.method(api, 'request', async path => {
    if (path === '/projects' || path === '/me/plan/projects') return [project]
    assert.fail('Unexpected request: ' + path)
  })
  const page = makePage()
  await page.load()
  assert.equal(page.data.showUnplanned, false)
  assert.equal(page.data.unplannedCount, 1)
  assert.equal(page.data.activeId, '')

  page.toggleUnplanned()
  assert.equal(page.data.activeCard[0].id, project.id)
  assert.equal(page.data.activeCard[0].checkinStatusLabel, '今日未安排')
  assert.equal(page.data.hasShareableProjects, false)
  const loadDrawer = t.mock.method(page, 'loadDrawer', () => {})
  await page.openFeed({ detail: { id: project.id } })
  assert.equal(page.data.feedProject.id, project.id)
  assert.equal(loadDrawer.mock.callCount(), 1)
  await page.checkIn({ detail: { id: project.id } })
  page.closeFeed()
  page.toggleUnplanned()
  assert.equal(page.data.activeId, '')
  assert.equal(request.mock.callCount(), 2)
})

test('expanding keeps unplanned projects out of the shared checklist and moves a newly scheduled project into it', async t => {
  const today = beijingTodayKey()
  const scheduled = { id: 'scheduled', title: '阅读了么' }
  const work = { id: 'work', title: '上班了么', excluded_dates: [today] }
  global.wx = { getStorageSync: () => [], showToast() {}, showActionSheet: ({ success }) => success({ tapIndex: 0 }) }
  t.mock.method(api, 'request', async (path, method) => {
    if (path === '/projects' || path === '/me/plan/projects') return [scheduled, work]
    assert.deepEqual([path, method], ['/me/plan/projects/work/include-today', 'PUT'])
  })
  const page = makePage()
  await page.load()
  page.toggleUnplanned()
  assert.deepEqual(page.data.projects.map(item => item.id), ['scheduled', 'work'])
  page.openChecklistShare()
  assert.deepEqual(page.data.checklistShare.projects.map(item => item.id), ['scheduled'])
  page.resetChecklistShare()

  page.switchProject(work.id)
  await page.showProjectPlanMenu({ currentTarget: { dataset: { id: work.id } } })
  assert.equal(page.data.unplannedCount, 0)
  assert.equal(page.data.activeId, work.id)
  assert.equal(page.data.activeCard[0].unplannedToday, false)
  assert.equal(page.data.christmasProgress.total, 2)
})

test('a stale checked-today flag triggers a date refresh instead of blocking silently or writing yesterday', async t => {
  let refreshed = 0
  global.wx = { showToast() {} }
  const request = t.mock.method(api, 'request', async () => assert.fail('must not write'))
  const page = makePage({ selectionDate: '2020-01-01', projects: [{ id: 'habit', checked_today: true }] })
  page.load = async () => { refreshed++ }
  await page.checkIn({ detail: { id: 'habit' } })
  assert.equal(refreshed, 1)
  assert.equal(request.mock.callCount(), 0)
})

test('midnight refresh waits for an active operation and resumes after it finishes', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let loaded = 0, scheduled = 0
  const page = makePage({ actionBusy: true })
  page.load = async () => { loaded++ }
  page.scheduleDayRefresh = () => { scheduled++ }
  await page.refreshForNewDay()
  assert.equal(loaded, 0)
  page.data.actionBusy = false
  t.mock.timers.tick(1000)
  await Promise.resolve()
  assert.equal(loaded, 1)
  assert.equal(scheduled, 1)
})

for (const responseDate of ['2026-11-16', undefined, '2026-11-17']) {
  test(`a check-in response crossing midnight reloads instead of patching today's card (${responseDate || 'legacy response'})`, async t => {
    let now = Date.parse('2026-11-16T15:59:59Z')
    t.mock.method(Date, 'now', () => now)
    global.wx = { showToast() {} }
    let finishRequest, reloaded = 0, patched = 0, reminderSaved = 0
    t.mock.method(api, 'request', () => new Promise(resolve => { finishRequest = resolve }))
    const page = makePage({ selectionDate: '2026-11-16', projects: [{ id: 'habit', checked_today: false }] })
    page.reminderTickets = { habit: {} }
    page.reminderRenewals = { afterCheckin: async () => { reminderSaved++; return { status: 'saved' } } }
    page.load = async () => { reloaded++ }
    page.updateProject = () => { patched++ }
    const pending = page.checkIn({ detail: { id: 'habit' } })
    now = Date.parse('2026-11-16T16:00:01Z')
    // Re-entering the tab may already have loaded the next day's pending card.
    page.data.selectionDate = '2026-11-17'
    finishRequest({ id: 'record', local_date: responseDate, user: { id: 'me' } })
    await pending
    assert.equal(reloaded, 1)
    assert.equal(patched, 0)
    assert.equal(reminderSaved, 0)
    assert.equal(page.data.actionBusy, false)
    assert.equal(page.data.projects[0].checked_today, false)
  })
}

test('actual completion excludes skips while streak remains unchanged', () => {
  const metrics = habitMetrics({ total_days: 7, current_streak: 7, month_days: 7,
    completed_days: 2, skipped_days: 5, month_completed_days: 2, month_skipped_days: 5 },
    Date.parse('2026-11-10T04:00:00Z'))
  assert.equal(metrics.completion_progress, 20)
  assert.equal(metrics.completed_days, 2)
  assert.equal(metrics.skipped_days, 5)
  assert.equal(metrics.current_streak, 7)
})

test('the work clock link stays available after each work project is checked in', async t => {
  const destinations = []
  global.wx = { navigateToMiniProgram: ({ appId, path }) => destinations.push([appId, path]) }
  const today = beijingTodayKey()
  t.mock.method(api, 'request', async () => ({ id: 'record', local_date: today }))

  for (const [title, label] of [
    ['上班了么', '去「牛马时钟」打卡上班'],
    ['下班了么', '去「牛马时钟」打卡下班']
  ]) {
    const page = makePage()
    page.showProjects([{ id: 'work', title }, { id: 'other', title: '散步了么' }], today)
    assert.equal(page.data.activeCard[0].niumaClockLinkLabel, label)

    await page.checkIn({ detail: { id: 'work' } })
    assert.equal(page.data.activeCard[0].checked_today, true)
    assert.equal(page.data.activeCard[0].niumaClockLinkLabel, label)
    page.openNiumaClock()
  }

  assert.deepEqual(destinations, [
    ['wx21b86ba217ad0588', 'pages/index/index'],
    ['wx21b86ba217ad0588', 'pages/index/index']
  ])
})

test('completion leads the completed rows before its visible animation; switching does not reorder', () => {
  const page = makePage()
  const old = { id: 'old', checked_today: true, my_checkin: { created_at: '2026-11-20T08:00:00Z' } }
  page.showProjects([{ id: 'a' }, old, { id: 'b' }])
  const ids = () => page.data.projects.map(item => item.id)
  page.data.finishingId = 'a'
  let measure
  page.createSelectorQuery = () => ({
    select() { return this }, boundingClientRect() { return this }, exec(callback) { measure = callback }
  })
  page.updateProject('a', { checked_today: true, my_checkin: { created_at: '2026-11-20T09:00:00Z' } })
  assert.deepEqual(ids(), ['b', 'a', 'old'])
  assert.equal(page.data.queueScrollTarget, 'queue-row-a')
  assert.equal(page.data.awaitingQueueId, 'a')
  measure([{ top: 100, bottom: 300 }, { top: 150, bottom: 200, height: 50 }])
  assert.equal(page.data.awaitingQueueId, '')
  assert.deepEqual(ids(), ['b', 'a', 'old'])
  page.finishSwitch(old)
  assert.deepEqual(ids(), ['b', 'a', 'old'])
  page.showProjects([...page.data.projects].reverse())
  assert.deepEqual(ids(), ['b', 'a', 'old'])
})
