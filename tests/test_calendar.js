// 作者：DBAA-LCT｜日历回归测试
// 这些用例覆盖分享、组队、话题等社交能力：测试期间打开社交开关，个人模式用例见 test_personal_mode.js。
require('../miniprogram/config').SOCIAL_ENABLED = true
const assert = require('node:assert/strict')
const test = require('node:test')
const { randomQuotaTheme } = require('../miniprogram/pages-account/topic-quota/theme')

const apiPath = require.resolve('../miniprogram/api/request')
const api = { errorToast() {}, request() { assert.fail('Unexpected API request') } }
require.cache[apiPath] = { id: apiPath, filename: apiPath, loaded: true, exports: api }
global.getApp = () => ({ ensureLogin: async () => {} })
let definition
global.Page = page => { definition = page }
require('../miniprogram/pages/spider-track-preview/index.js')
const todayPage = definition
require('../miniprogram/pages-projects/checklist-share/index.js')
const checklistSharePage = definition
require('../miniprogram/pages/calendar/calendar.js')
const statisticsPage = definition
// 待办统计不再单独占一个页面，它是统计页的 projectOnly 变体
const projectStatisticsPage = require('../miniprogram/pages/calendar/statistics-page')
  .createStatisticsPage('/pages/calendar/calendar', true)
require('../miniprogram/pages-account/settings/index.js')
const settingsPage = definition
require('../miniprogram/pages-account/topic-quota/index.js')
const topicQuotaPage = definition
require('../miniprogram/pages-account/tab-layout/index.js')
const tabLayoutPage = definition
require('../miniprogram/pages/calendar-timeline/index.js')
const agendaPage = definition
require('../miniprogram/pages-history/habit-detail/habit-detail.js')
const habitDetailPage = definition
require('../miniprogram/pages-account/about/index.js')
const aboutPage = definition
require('../miniprogram/pages-account/release-notes/index.js')
const releaseNotesPage = definition
global.Component = component => { definition = component }
require('../miniprogram/components/checkin-note-sheet/index.js')
const noteSheet = definition
require('../miniprogram/components/feature-dot/index.js')
const featureDot = definition
require('../miniprogram/components/topic-stack/index.js')
const topicStack = definition
const { calendarState, beijingTodayKey, beijingTimeText } = require('../miniprogram/utils/habit-calendar')
const bundledReleaseVersion = require('../miniprogram/utils/release-notes-version')

function makePage(def, data = {}) {
  const page = { ...def, data: { ...def.data, ...data }, setData(patch, callback) { Object.assign(this.data, patch); if (callback) callback() } }
  if (def === statisticsPage && data.entries) {
    page.calendarSession()
    page.entries = data.entries
    delete page.data.entries
  }
  return page
}

test('today checklist sends the selected real projects to a native WeChat share card', async t => {
  const today = beijingTodayKey()
  const page = makePage(todayPage, { selectionDate: today, projects: [
    { id: 'reading', title: '阅读', checked_today: true },
    { id: 'running', title: '跑步' }, { id: 'study', title: '学习' },
    { id: 'guide', title: '打卡示例', isGuide: true }
  ] })
  const id = 'a'.repeat(32)
  const calls = []
  t.mock.method(api, 'request', async (...args) => {
    calls.push(args)
    return args[1] === 'POST' ? { id } : { date: today, titles: ['阅读', '跑步'] }
  })

  assert.equal(agendaPage.openChecklistShare, undefined)
  const oldWx = global.wx
  t.after(() => { global.wx = oldWx })
  const navigations = []
  global.wx = { navigateTo({ url }) { navigations.push(url) } }
  page.openProjects()
  assert.deepEqual(navigations, ['/pages-projects/plan-manager/index'])
  page.openCreateProject()
  assert.equal(navigations.at(-1), '/pages-projects/create/create?from=today')
  page.openChecklistShare()
  assert.deepEqual(page.data.checklistShare.projects.map(item => item.id), ['reading', 'running', 'study'])
  assert.equal(page.data.checklistShare.rows, 2)
  await page.prepareChecklistShare()
  assert.equal(calls.length, 0)
  page.toggleAllChecklistProjects()
  assert.deepEqual(page.data.checklistShare.selected, ['reading', 'running', 'study'])
  assert.ok(page.data.checklistShare.projects.every(item => item.checked))
  page.toggleAllChecklistProjects()
  assert.deepEqual(page.data.checklistShare.selected, [])
  assert.ok(page.data.checklistShare.projects.every(item => !item.checked))
  page.toggleAllChecklistProjects()
  page.selectChecklistShare({ detail: { value: ['reading', 'running'] } })
  assert.deepEqual(page.data.checklistShare.projects.map(item => item.checked), [true, true, false])
  await page.prepareChecklistShare()
  assert.deepEqual(calls, [['/me/plan/shares', 'POST', { date: today,
    projects: [{ id: 'reading' }, { id: 'running' }], allow_friend_join: true }]])
  const shareEvent = { from: 'button', target: { id: 'send-checklist-share' } }
  assert.equal(page.onShareAppMessage(shareEvent).path, '/pages-projects/checklist-share/index?id=' + id)
  assert.equal(page.onShareAppMessage({ from: 'menu' }).path, '/pages/spider-track-preview/index')
  const recipient = makePage(checklistSharePage)
  await recipient.onLoad({ id })
  assert.deepEqual(calls[1], ['/schedule-shares/' + id + '/checklist'])
  assert.deepEqual(recipient.data.checklist.projects.map(item => item.title), ['阅读', '跑步'])
  page.selectChecklistShare({ detail: { value: [] } })
  assert.equal(page.onShareAppMessage(shareEvent).path, '/pages/spider-track-preview/index')
})

test('a shared checklist can join one item then all remaining eligible items', async t => {
  const id = 'b'.repeat(32)
  t.mock.method(api, 'request', async (_, method, body) => method === 'POST'
    ? { added: body.index === undefined ? [4] : [body.index] }
    : { date: beijingTodayKey(), projects: [
        { title: '阅读', index: 1, joinable: true }, { title: '跑步', index: 4, joinable: true },
        { title: '私密打卡', index: 6, joinable: false }
      ] })
  const previousWx = global.wx
  global.wx = { showToast() {} }
  t.after(() => { global.wx = previousWx })
  const recipient = makePage(checklistSharePage)
  await recipient.onLoad({ id })
  await recipient.joinOne({ currentTarget: { dataset: { index: 1 } } })
  assert.equal(recipient.data.checklist.remaining, 1)
  await recipient.joinAll()
  assert.equal(recipient.data.checklist.remaining, 0)
  assert.deepEqual(recipient.data.checklist.projects.filter(item => item.added).map(item => item.index), [1, 4])
  assert.deepEqual(api.request.mock.calls.slice(1).map(call => call.arguments.slice(1)), [['POST', { index: 1 }], ['POST', {}]])
})

test('today checklist can create a project when sharing is unavailable', t => {
  const oldWx = global.wx
  t.after(() => { global.wx = oldWx })
  const navigations = []
  global.wx = { navigateTo({ url }) { navigations.push(url) } }
  const page = makePage(todayPage, { selectionDate: beijingTodayKey(), projects: [{ isGuide: true }] })
  page.openChecklistShare()
  assert.equal(page.data.checklistShare, null)
  page.openCreateProject()
  assert.deepEqual(navigations, ['/pages-projects/create/create?from=today'])
})

function mountDot(t, target) {
  const dot = makePage(featureDot.methods, { ...featureDot.data, target })
  featureDot.lifetimes.attached.call(dot)
  t.after(() => featureDot.lifetimes.detached.call(dot))
  return dot
}

test('settings, schedule and topic actions do not display release dots', t => {
  const previousWx = global.wx
  global.wx = { getStorageSync: () => undefined }
  t.after(() => { global.wx = previousWx })
  const targets = ['settings', 'niumaClockLink', 'tabLayout', 'autoOpenNote', 'todayTopicVisibility',
    'topicQuota', '/pages/calendar-timeline/index', 'calendarNewEvent',
    '/pages/spider-track-preview/index', 'drawTodayTopic', 'writeTopicNote']
  assert.ok(targets.every(target => !mountDot(t, target).data.visible))
})

test('release notes dots follow the installed version and clear when the log is displayed', t => {
  let version = '0.0.1'
  const storage = new Map([[`feature-guide:seen:releaseNotes:${version}`, true]])
  const releaseNotesKey = `feature-guide:seen:releaseNotes:${bundledReleaseVersion}`
  const originalWx = global.wx
  t.after(() => { global.wx = originalWx })
  const routes = []
  global.wx = { getStorageSync: key => storage.get(key), setStorageSync: (key, value) => storage.set(key, value),
    getAccountInfoSync: () => ({ miniProgram: { version } }),
    navigateTo: ({ url }) => routes.push(url) }

  const targets = ['/pages/profile/profile', 'about', 'releaseNotes']
  assert.ok(targets.every(target => !mountDot(t, target).data.visible))
  version = bundledReleaseVersion
  const dots = targets.map(target => mountDot(t, target))
  assert.deepEqual(dots.map(dot => dot.data.visible), [true, true, true])
  assert.equal(mountDot(t, 'settings').data.visible, false)
  aboutPage.openReleaseNotes()
  assert.deepEqual(routes, ['/pages-account/release-notes/index'])
  assert.equal(storage.has(releaseNotesKey), false)

  releaseNotesPage.onReady()
  assert.equal(storage.get(releaseNotesKey), true)
  assert.deepEqual(dots.map(dot => dot.data.visible), [false, false, false])
  assert.equal(mountDot(t, 'releaseNotes').data.visible, false)
  version = ''
  assert.equal(mountDot(t, 'releaseNotes').data.visible, false)
  version = '999.0.0'
  assert.equal(mountDot(t, 'releaseNotes').data.visible, true)
})

test('release history stays on the list unless a version is selected', t => {
  const originalWx = global.wx
  t.after(() => { global.wx = originalWx })
  const routes = []
  global.wx = {
    navigateTo: ({ url }) => routes.push(url),
    getStorageSync: () => true,
    setNavigationBarTitle: () => {}
  }
  const page = makePage(releaseNotesPage)
  const [, previous] = page.data.releases
  page.onLoad({ version: 'unknown' })
  page.onReady()
  assert.equal(page.data.selected, null)
  const template = require('node:fs').readFileSync(
    require.resolve('../miniprogram/pages-account/release-notes/index.wxml'), 'utf8')
  assert.match(template, /<navigator wx:for="{{releases}}"[^>]*url="\/pages-account\/release-notes\/index\?version={{item.version}}"/)
  const detail = makePage(releaseNotesPage)
  detail.onLoad({ version: previous.version })
  assert.equal(detail.data.selected, previous)
  detail.onReady()
  const todayHistory = makePage(releaseNotesPage)
  todayHistory.onLoad()
  assert.equal(todayHistory.data.selected, null)
  todayHistory.onReady()
  assert.deepEqual(routes, [])
})

test('release notes shortcuts open the matching tab or management page', t => {
  const { takeStatisticsEntry } = require('../miniprogram/utils/statistics-preference')
  const originalWx = global.wx
  t.after(() => { global.wx = originalWx })
  const calls = []
  global.wx = {
    switchTab: ({ url }) => calls.push(['tab', url, takeStatisticsEntry()]),
    navigateTo: ({ url }) => calls.push(['page', url])
  }

  for (const target of ['today', 'schedule', 'statisticsDate', 'statisticsProject', 'projects', 'subscriptions']) {
    releaseNotesPage.openModule({ currentTarget: { dataset: { target } } })
  }
  assert.deepEqual(calls, [
    ['tab', '/pages/spider-track-preview/index', undefined],
    ['tab', '/pages/calendar-timeline/index', undefined],
    ['tab', '/pages/calendar/calendar', 'date'],
    ['tab', '/pages/calendar/calendar', 'project'],
    ['page', '/pages-projects/plan-manager/index'],
    ['page', '/pages-account/subscriptions/index']
  ])
})

test('release notes copy a web link after confirmation', t => {
  const originalWx = global.wx
  t.after(() => { global.wx = originalWx })
  let modal
  const copied = []
  global.wx = { showModal: options => { modal = options }, setClipboardData: ({ data }) => copied.push(data) }
  const url = 'https://example.com/updates'
  releaseNotesPage.copyLink({ currentTarget: { dataset: { url } } })
  modal.success({ confirm: false })
  assert.deepEqual(copied, [])
  modal.success({ confirm: true })
  assert.deepEqual(copied, [url])
})

test('the layout editor persists preferences and the statistics routes load the requested views', async t => {
  const storage = new Map([['display:tab-layout', { agenda: false, order: ['today', 'invalid', 'today'] }]])
  const originalWx = global.wx
  t.after(() => { global.wx = originalWx })
  global.wx = { getStorageSync: key => storage.get(key), setStorageSync: (key, value) => storage.set(key, value) }
  const layout = makePage(tabLayoutPage)
  layout.onShow()
  assert.deepEqual(layout.data.tabs.map(tab => tab.text), ['今日', '日程', '统计', '我的'])
  assert.equal(layout.data.statisticsExpanded, false)
  layout.toggleStatistics()
  assert.equal(layout.data.statisticsExpanded, true)
  layout.selectEntry({ currentTarget: { dataset: { id: 'projectStatistics' } } })
  assert.equal(layout.data.selectedId, 'projectStatistics')
  layout.toggleStatistics()
  assert.equal(layout.data.statisticsExpanded, false)
  assert.equal(layout.data.previewTabs.length, 5)
  layout.createSelectorQuery = () => ({
    selectAll() { return this },
    select() { return this },
    boundingClientRect(callback) { callback(layout.data.tabs.map(() => ({ height: 48 }))); return this },
    exec() {}
  })
  const handle = { dataset: { id: 'profile' } }
  const finger = clientY => ({ identifier: 1, clientY })
  layout.startSort({ currentTarget: { dataset: { id: 'projectStatistics' } }, touches: [finger(150)] })
  assert.equal(layout.drag, null)
  layout.startSort({ currentTarget: handle, touches: [finger(150)] })
  layout.moveSort({ touches: [finger(6)] })
  assert.deepEqual(layout.data.previewTabs.map(tab => tab.text), ['我的', '今日', '日程', '日期统计', '待办统计'])
  assert.equal(layout.data.tabs[0].text, '今日')
  layout.cancelSort()
  assert.deepEqual(layout.data.previewTabs.map(tab => tab.text), ['今日', '日程', '日期统计', '待办统计', '我的'])
  layout.startSort({ currentTarget: handle, touches: [finger(150)] })
  layout.moveSort({ touches: [finger(6)] })
  layout.endSort({ changedTouches: [finger(6)] })
  const reopened = makePage(tabLayoutPage)
  reopened.onShow()
  assert.deepEqual(reopened.data.tabs.map(tab => tab.text), ['我的', '今日', '日程', '统计'])
  assert.equal(reopened.data.dockCount, 4)
  const { dockTabs } = require('../miniprogram/utils/tab-layout')
  assert.deepEqual(reopened.data.tabs.filter(tab => tab.dockEnabled).map(tab => tab.id),
    dockTabs(reopened.data.previewTabs).map(tab => tab.id))

  for (const [definition, mode] of [[projectStatisticsPage, 'project'], [statisticsPage, 'date']]) {
    const page = makePage(definition)
    const loads = []
    page.afterPaint = callback => callback()
    page.refreshDate = async () => { loads.push('date') }
    page.loadStats = async () => { loads.push('project') }
    if (mode === 'date') {
      const { queueStatisticsEntry } = require('../miniprogram/utils/statistics-preference')
      queueStatisticsEntry('date', Date.now() + 1200)
    }
    page.onShow()
    assert.equal(page.data.statsMode, mode)
    assert.equal(page.data.fixedStatsMode, mode)
    assert.deepEqual(loads, [mode])
    if (mode === 'date') {
      page.openStatisticsEntry('combined')
      assert.equal(page.data.fixedStatsMode, '')
      assert.deepEqual(loads, ['date', 'date', 'project'])
    }
  }
})

test('statistics opens in the saved default view without changing it when switching tabs in the page', t => {
  const storage = new Map()
  t.mock.method(global, 'getApp', () => ({ globalData: { user: { can_delete_account: false } } }))
  const originalWx = global.wx
  t.after(() => { global.wx = originalWx })
  global.wx = { getStorageSync: key => storage.get(key), setStorageSync: (key, value) => storage.set(key, value) }
  const statistics = makePage(statisticsPage)
  statistics.afterPaint = () => {}
  statistics.onShow()
  assert.equal(statistics.data.statsMode, 'date')

  const settings = makePage(settingsPage)
  settings.changeStatisticsView({ detail: { value: '1' } })
  assert.equal(settings.data.statisticsViewIndex, 1)
  statistics.onShow()
  assert.equal(statistics.data.statsMode, 'project')
  statistics.selectStatsMode({ currentTarget: { dataset: { mode: 'date' } } })
  assert.equal(statistics.data.statsMode, 'date')
  statistics.onShow()
  assert.equal(statistics.data.statsMode, 'project')
})

const entries = [
  { id: 'a', project_id: 'habit-a', date: '2026-10-29' },
  { id: 'b', project_id: 'habit-b', date: '2026-10-29' },
  { id: 'c', project_id: 'habit-a', date: '2026-10-30' }
]

test('project selection updates immediately without a canvas or a scroll target change', () => {
  const projects = ['first', 'second', 'third'].map(id => ({ id }))
  const page = makePage(todayPage, { projects, activeId: 'first', activeCard: [projects[0]],
    reminderEditor: { id: 'first' }, queueScrollTarget: 'queue-row-first' })
  page.visible = true

  page.selectProject({ currentTarget: { dataset: { id: 'second' } } })
  assert.equal(page.data.activeId, 'second')
  assert.equal(page.data.cardSwitchMotion, 1)
  assert.deepEqual(page.data.activeCard, [projects[1]])
  assert.equal(page.data.reminderEditor, null)

  page.selectProject({ currentTarget: { dataset: { id: 'third' } } })
  assert.equal(page.data.activeId, 'third')
  assert.equal(page.data.cardSwitchMotion, 2)
  assert.deepEqual(page.data.activeCard, [projects[2]])
  assert.equal(page.data.queueScrollTarget, 'queue-row-first')
  assert.deepEqual(page.data.projects, projects)

  page.setData({ reduceMotion: true })
  page.selectProject({ currentTarget: { dataset: { id: 'first' } } })
  assert.equal(page.data.activeId, 'first')
  assert.equal(page.data.cardSwitchMotion, 0)
})

test('an unsupported accessibility API cannot block project selection or notes', () => {
  const projects = [{ id: 'first' }, { id: 'second' }]
  const page = makePage(todayPage, { projects, activeId: 'first', activeCard: [projects[0]] })
  page.visible = true
  page.getTabBar = () => null
  page.selectComponent = () => null
  page.loadDrawer = () => {}
  global.wx = { getAccessibilityInfo() { throw new Error('Not implemented on this client') } }
  try {
    assert.doesNotThrow(() => page.selectProject({ currentTarget: { dataset: { id: 'second' } } }))
    assert.equal(page.data.activeId, 'second')
    assert.doesNotThrow(() => page.openFeed({ detail: { id: 'second' } }))
    assert.equal(page.data.feedOpen, true)
    page.closeFeed()
  } finally { delete global.wx }
})

test('the Today page labels projects scheduled for today, including completed projects', async t => {
  const today = '2026-11-11'
  const page = makePage(todayPage, { projects: [{ id: 'completed', checked_today: true }] })
  page.loadVersion = 1
  const request = t.mock.method(api, 'request', async () => [
    { id: 'completed', included: true, schedule: { mode: 'daily' } },
    { id: 'weekly', included: true, schedule: { mode: 'weekly', weekdays: [3] } },
    { id: 'rest-day', included: true, schedule: { mode: 'cycle', start_date: '2026-11-10', work_days: 1, rest_days: 1 } },
    { id: 'another-weekday', included: true, schedule: { mode: 'weekly', weekdays: [5] } },
    { id: 'added-today', included: true, included_dates: [today], schedule: { mode: 'weekly', weekdays: [5] } },
    { id: 'removed-today', included: true, excluded_dates: [today] },
    { id: 'removed-from-plan', included: false }
  ])

  await page.loadTodayPlan(1, today)

  assert.deepEqual(page.data.todayPlanIds, { completed: true, weekly: true, 'added-today': true })
  assert.equal(page.data.projects[0].checked_today, true)
  assert.equal(request.mock.calls[0].arguments[0], '/me/plan/projects')
})

test('long-pressing a Today project adds it to the plan and then removes only today', async t => {
  const id = 'exercise'
  const today = beijingTodayKey()
  const page = makePage(todayPage, { projects: [{ id, favorite: true }] })
  page.visible = true
  page.todayPlanDate = today
  const options = []
  const sheets = {
    showActionSheet({ itemList, success }) { options.push(itemList); success({ tapIndex: 0 }) },
    showToast() {}
  }
  const previousWx = global.wx
  global.wx = sheets
  t.after(() => { global.wx = previousWx })
  const request = t.mock.method(api, 'request', async () => ({}))
  const event = { currentTarget: { dataset: { id } } }

  await page.showProjectPlanMenu(event)
  assert.equal(page.data.todayPlanIds[id], true)
  await page.showProjectPlanMenu(event)
  assert.equal(page.data.todayPlanIds[id], undefined)
  assert.deepEqual(options, [['添加今日安排'], ['移除今日安排']])
  assert.deepEqual(request.mock.calls.map(call => call.arguments.slice(0, 2)), [
    ['/me/plan/projects/exercise/include-today', 'PUT'],
    ['/me/plan/projects/exercise/exclude-today', 'PUT']
  ])
  assert.deepEqual(page.data.projects, [])
})

test('a skipped project leaves the pending queue without counting as a check-in', async t => {
  const item = { id: 'exercise', favorite: true }
  const page = makePage(todayPage, { projects: [item], activeId: item.id })
  page.checkinSound = { play() {} }
  const checkin = { id: 'record', skipped: true, user: { id: 'me' } }
  t.mock.method(global, 'getApp', () => ({ globalData: {} }))
  t.mock.method(api, 'request', async () => checkin)

  await page.checkIn({ detail: { id: item.id, skipped: true } })

  assert.deepEqual(api.request.mock.calls[0].arguments, ['/checkins/skip', 'POST', { project_id: item.id }])
  assert.equal(page.data.activeCard[0].checked_today, true)
  assert.equal(page.data.activeCard[0].checkinState, 'skipped')
  assert.equal(page.data.activeCard[0].checkinStatusLabel, '已跳过')
  assert.equal(page.data.christmasProgress.done, 0)
  assert.equal(page.data.activeCard[0].my_checkin, checkin)
})

test('the optional note editor opens only after a successful check-in and only when enabled', async t => {
  const previousWx = global.wx
  const storage = new Map()
  global.wx = { getStorageSync: key => storage.get(key), setStorageSync: (key, value) => storage.set(key, value) }
  t.after(() => { global.wx = previousWx })
  t.mock.method(global, 'getApp', () => ({ globalData: {} }))
  t.mock.method(api, 'request', async (path, _method, body) => ({
    id: 'record-' + body.project_id, local_date: beijingTodayKey(), skipped: path.endsWith('/skip'),
    duration_seconds: body.duration_seconds, content: '', image_urls: []
  }))
  const settings = makePage(settingsPage)
  const projects = ['off', 'skip', 'timed'].map(id => ({ id, visibility: 'private' }))
  const page = makePage(todayPage, { projects })
  page.checkinSound = { play() {} }
  assert.equal(settings.data.autoOpenNote, false)
  await page.checkIn({ detail: { id: 'off' } })
  assert.equal(page.data.noteEditor, null)
  settings.changeAutoOpenNote({ detail: { value: true } })
  await page.checkIn({ detail: { id: 'skip', skipped: true } })
  assert.equal(page.data.noteEditor, null)
  await page.checkIn({ detail: { id: 'timed', durationSeconds: 30 } })
  assert.equal(page.data.actionBusy, false)
  assert.equal(page.data.noteEditor.id, 'record-timed')
})

test('an older service cannot turn a skip into a regular check-in', async t => {
  const item = { id: 'exercise', favorite: true }
  const page = makePage(todayPage, { projects: [item], activeId: item.id })
  const errorToast = t.mock.method(api, 'errorToast', () => {})
  const request = t.mock.method(api, 'request', async () => {
    throw Object.assign(new Error('Method Not Allowed'), { statusCode: 405 })
  })

  await page.checkIn({ detail: { id: item.id, skipped: true } })

  assert.deepEqual(request.mock.calls.map(call => call.arguments[0]), ['/checkins/skip'])
  assert.equal(page.data.projects[0], item)
  assert.equal(page.data.actionBusy, false)
  assert.equal(errorToast.mock.calls[0].arguments[0].message, '服务更新后可使用今天跳过')
})

test('each successful friend check-in prompts for missing profile fields and can be skipped', async () => {
  const projects = ['private', 'failed', 'first', 'second', 'complete', 'nickname'].map(id => ({
    id, favorite: true, visibility: id === 'private' ? 'private' : 'friends', today_users: []
  }))
  const page = makePage(todayPage, { projects })
  const previousApp = global.getApp
  const previousRequest = api.request
  const app = { globalData: {} }
  const dialogs = [], destinations = []
  global.getApp = () => app
  global.wx = {
    showModal: dialog => dialogs.push(dialog), switchTab: ({ url }) => destinations.push(url)
  }
  const complete = { id: 'complete-user', nickname: '小林', avatar_url: '/images/files/avatar.png' }
  api.request = async (_path, _method, { project_id }) => {
    if (project_id === 'failed') throw new Error('offline')
    const user = project_id === 'complete' ? complete : project_id === 'nickname'
      ? { ...complete, id: 'nickname-user', nickname: '微信用户' } : { id: 'me', nickname: '小林' }
    return { id: `record-${project_id}`, project_id, user, content: '', image_urls: [] }
  }
  try {
    for (const id of ['private', 'failed', 'complete']) await page.checkIn({ detail: { id } })
    assert.equal(dialogs.length, 0)
    await page.checkIn({ detail: { id: 'first' } })
    assert.equal(page.data.projects.find(item => item.id === 'first').checked_today, true)
    assert.equal(dialogs[0].cancelText, '稍后')
    assert.match(dialogs[0].content, /设置头像，/)
    dialogs[0].success({ confirm: false })
    await page.checkIn({ detail: { id: 'second' } })
    assert.equal(dialogs.length, 2)
    assert.deepEqual(destinations, [])

    await page.checkIn({ detail: { id: 'nickname' } })
    assert.match(dialogs[2].content, /设置昵称，/)
    dialogs[2].success({ confirm: true })
    assert.deepEqual(destinations, ['/pages/profile/profile'])
    assert.equal(app.globalData.openProfileEditor, true)
  } finally {
    global.getApp = previousApp
    api.request = previousRequest
    delete global.wx
  }
})

test('historical note editing stays on the selected day and deletion preserves the check-in', async () => {
  const date = '2026-10-29'
  const post = { id: 'a' }
  const page = makePage(habitDetailPage, { selectedDate: date, selectedEntry: entries[0], dayPosts: [post] })
  page.dayCache = { [date]: [post] }
  let dialog
  const requests = []
  global.wx = { showModal: options => { dialog = options }, showToast() {} }
  api.request = async (...args) => { requests.push(args) }
  page.loadDayPosts = async requested => {
    assert.equal(requested, date)
    assert.equal(page.dayCache[date], undefined)
    page.setData({ dayPosts: [] })
  }
  try {
    page.onMomentEdit({ detail: { id: 'a' } })
    assert.deepEqual(page.data.noteEditor, { id: 'a', date })
    page.closeNoteEditor()
    assert.equal(page.data.noteEditor, null)
    page.onMomentDelete({ detail: { id: 'a' } })
    assert.match(dialog.content, /打卡记录会保留/)
    await dialog.success({ confirm: false })
    assert.deepEqual(requests, [])
    await dialog.success({ confirm: true })
    assert.deepEqual(requests, [['/checkins/a/post', 'DELETE']])
    assert.equal(page.data.selectedEntry.id, 'a')
    assert.deepEqual(page.data.dayPosts, [])
  } finally { delete global.wx }
})

test('the inline editor keeps photo URLs, saves only note fields and refreshes the selected day', async () => {
  const date = '2026-10-29'
  const page = makePage(statisticsPage, { selectedDate: date, dayPosts: [{ id: 'a' }] })
  page.dayCache = { [date]: page.data.dayPosts }
  page.onMomentEdit({ detail: { id: 'a' } })
  const editor = makePage({ ...noteSheet.methods, data: noteSheet.data }, { checkinId: page.data.noteEditor.id })
  const requests = []
  api.request = async (...args) => {
    requests.push(args)
    return { content: '旧随笔', image_urls: ['/images/files/old.jpg'], note_private: true, local_date: '2026-10-29' }
  }
  api.downloadImage = async () => { throw new Error('preview unavailable') }
  let refreshed
  page.loadDayPosts = day => { refreshed = day }
  editor.triggerEvent = event => { if (event === 'saved') page.onNoteSaved() }
  global.wx = { showToast() {} }
  try {
    await noteSheet.lifetimes.attached.call(editor)
    await editor.save({ detail: { value: '新随笔' } })
    assert.deepEqual(requests, [['/checkins/a/post'], ['/checkins/a', 'PATCH', {
      content: '新随笔', image_urls: ['/images/files/old.jpg'], note_private: true
    }]])
    assert.equal(page.data.noteEditor, null)
    assert.equal(page.dayCache[date], undefined)
    assert.equal(refreshed, date)
  } finally { delete api.downloadImage; delete global.wx }
})

test('a shared drawer groups repeat check-ins by author and keeps their first time when the count changes', async () => {
  const id = 'a'.repeat(32)
  const date = beijingTodayKey()
  const page = makePage(todayPage)
  const calls = []
  const post = (id, hour, content, author = id) => ({ id, user: { id: author, nickname: author }, content, image_urls: [],
    created_at: date + 'T' + hour + ':00:00Z' })
  const records = [post('repeat', '10', '以前写在再次打卡上的随笔', 'alice'), post('bob', '09', '早上完成'),
    { ...post('deleted-note', '07', '', 'alice'), post_deleted: true }, post('first', '08', '', 'alice')]
  page.getTabBar = () => null
  page.load = async () => {}
  page.prepareReminderRenewals = () => {}
  global.wx = { onWindowResize() {} }
  api.request = async (...args) => {
    calls.push(args)
    if (args[0].startsWith('/shares/')) return { project_id: 'habit', title: '练了么', joined: true }
    return records
  }
  try {
    page.onLoad({ shareId: id })
    await page.onShow()
    assert.deepEqual(calls, [['/shares/' + id + '/open', 'POST'], ['/projects/habit/checkins?day=' + date + '&include_deleted_posts=true&include_topic_notes=true'], ['/projects/habit/today-topic']])
    assert.equal(page.data.feedOpen, true)
    assert.equal(page.data.feedProject.title, '练了么')
    assert.deepEqual(page.data.feedPosts.map(({ id, checkinCount, timeText }) => [id, checkinCount, timeText]),
      [['repeat', 3, '15:00'], ['bob', 1, '17:00']])
    records.shift()
    await page.loadDrawer()
    assert.deepEqual(page.data.feedPosts.map(({ id, checkinCount, timeText }) => [id, checkinCount, timeText]),
      [['first', 2, '15:00'], ['bob', 1, '17:00']])
    page.closeFeed()
    assert.equal(page.data.sharedTarget, null)
  } finally { delete global.wx }
})

test('the older API can open an invite share with an empty project drawer', async () => {
  const page = makePage(todayPage, { sharedNote: true })
  page.sharedNoteId = 'invalid'
  api.request = async () => assert.fail('invalid shares must not reach the API')
  await page.loadDrawer()
  assert.match(page.data.sharedUnavailable, /链接不完整/)
  page.sharedNoteId = 'a'.repeat(32)
  const sharePath = '/shares/' + page.sharedNoteId
  const calls = []
  api.request = async (...args) => {
    calls.push(args)
    if (args[0] === sharePath + '/open') throw Object.assign(new Error('Not Found'), { statusCode: 404 })
    if (args[0] === sharePath) return { joins_project: true }
    if (args[0] === sharePath + '/join') return { project_id: 'habit', title: '练了么', joined: true }
    return []
  }
  await page.loadDrawer()
  assert.deepEqual(calls, [[sharePath + '/open', 'POST'], [sharePath], [sharePath + '/join', 'POST'],
    ['/projects/habit/checkins?day=' + beijingTodayKey() + '&include_deleted_posts=true&include_topic_notes=true'], ['/projects/habit/today-topic']])
  assert.equal(page.data.feedOpen, true)
  assert.equal(page.data.sharedUnavailable, '')
  assert.equal(page.data.feedLoading, false)
  assert.deepEqual(page.data.feedPosts, [])
})

test('topic cards use the mini program identity for bank topics and keep contributor attribution', () => {
  const stack = makePage(topicStack)
  Object.assign(stack, topicStack.methods, {
    properties: { disabled: true, topics: [
      { content: '旧接口返回的题' },
      { content: '内置话题', author: { built_in: true, nickname: 'ChatGPT' } },
      { content: '用户投稿', author: { nickname: '投稿人', avatar_url: 'https://example.com/user.png' } }
    ] }
  })
  topicStack.lifetimes.attached.call(stack)
  assert.deepEqual(stack.data.cards.map(card => [card.nickname, card.avatar]), [
    ['「你练了么」话题库', '/assets/brand/app-icon-144.png'],
    ['「你练了么」话题库', '/assets/brand/app-icon-144.png'],
    ['投稿人', 'https://example.com/user.png']
  ])
  topicStack.lifetimes.detached.call(stack)
})

test('Today fetches three topics at a time and publishes the selected choice', async t => {
  const storage = new Map()
  const originalWx = global.wx
  t.after(() => { global.wx = originalWx })
  global.wx = {
    ...originalWx,
    getStorageSync: key => storage.get(key),
    setStorageSync: (key, value) => storage.set(key, value)
  }
  const date = beijingTodayKey()
  const path = '/projects/group/today-topic'
  const drawn = { id: 12, slot: 0, content: '若结果并非所愿，那么坚持是否有意义？', draw_token: 'draw-token' }
  const choices = [{ id: 4, slot: 0, content: '第一题', draw_token: 'first-token' },
    { ...drawn, slot: 1 }, { id: 7, slot: 2, content: '第三题', draw_token: 'another-token' }]
  const page = makePage(todayPage, { projects: [{ id: 'group', title: '学了么' }] })
  const dock = { hidden: false, syncSelected(_, data) { this.hidden = data.feedOpen } }
  page.getTabBar = () => dock
  const request = t.mock.method(api, 'request', async (url, method, data) => {
    if (url === path + '/draw') return { local_date: date, choices }
    if (url !== path) return []
    if (!method) return { local_date: date, content: '', can_publish: true }
    assert.deepEqual(data, { local_date: date, topic_id: 12, draw_token: drawn.draw_token, vote_options: null })
    return { local_date: date, content: drawn.content, can_publish: false }
  })
  const opening = page.openFeed({ detail: { id: 'group' } })
  assert.equal(dock.hidden, true)
  await opening
  assert.equal(page.data.todayTopic.can_publish, true)
  assert.equal(request.mock.calls.filter(call => call.arguments[0] === path + '/draw').length, 0)
  dock.hidden = false
  const drawing = page.drawTodayTopic()
  assert.equal(dock.hidden, true)
  await drawing
  assert.equal(page.data.topicPickerOpen, true)
  assert.deepEqual(page.data.topicChoices, choices)
  assert.equal(page.data.topicSelection, -1)
  await page.publishTodayTopic()
  assert.equal(page.data.topicPickerOpen, true)
  assert.equal(request.mock.calls.filter(call => call.arguments[1] === 'PUT').length, 0)
  page.selectDrawnTopic({ detail: { index: 2 } })
  await page.drawTodayTopic()
  assert.deepEqual(page.data.topicChoices, choices)
  assert.equal(page.data.topicSelection, -1)
  assert.equal(request.mock.calls.filter(call => call.arguments[0] === path + '/draw').length, 2)
  page.selectDrawnTopic({ detail: { index: 1 } })
  assert.equal(page.data.topicSelection, 1)
  await page.publishTodayTopic()
  assert.equal(page.data.topicPickerOpen, false)
  assert.equal(dock.hidden, true)
  assert.equal(page.data.todayTopic.content, drawn.content)
  assert.deepEqual(page.data.topicChoices, [])
  assert.equal(page.data.topicDrawing, false)
  assert.equal(page.data.topicSaving, false)
  page.closeFeed()
  assert.equal(page.data.todayTopic, null)
  assert.equal(dock.hidden, false)
})

test('drawing expands the topic picker immediately and collapsing ignores late results', async t => {
  const date = beijingTodayKey()
  const page = makePage(todayPage, { feedOpen: true, feedProject: { id: 'group' },
    todayTopic: { local_date: date, can_publish: true }, feedPosts: [{ id: 'note' }] })
  let finishDraw
  const draw = new Promise(resolve => { finishDraw = resolve })
  t.mock.method(api, 'request', () => draw)
  const drawing = page.drawTodayTopic()
  assert.equal(page.data.topicPickerOpen, true)
  assert.equal(page.data.topicDrawing, true)
  page.cancelTodayTopic()
  assert.equal(page.data.topicPickerOpen, false)
  assert.equal(page.data.topicDrawing, false)
  finishDraw({ local_date: date, choices: [{ content: '迟到的题' }] })
  await drawing
  assert.deepEqual(page.data.topicChoices, [])
  assert.deepEqual(page.data.feedPosts, [{ id: 'note' }])
})

test('changing a published topic keeps it until confirmed and refreshes when check-in locks it', async t => {
  const date = beijingTodayKey()
  const path = '/projects/group/today-topic'
  const current = { local_date: date, content: '原来的话题？', can_publish: true }
  const choice = { id: 2, content: '换一道题？', draw_token: 'test-token' }
  const page = makePage(todayPage, { projects: [{ id: 'group' }] })
  page.getTabBar = () => null
  let locked = false
  const error = Object.assign(new Error('已有其他人完成打卡，今日话题已锁定'), { statusCode: 409 })
  const toast = t.mock.method(api, 'errorToast', () => {})
  t.mock.method(api, 'request', async (url, method) => {
    if (url === path + '/draw') return { local_date: date, choices: [choice] }
    if (url !== path) return []
    if (method === 'PUT') {
      locked = true
      throw error
    }
    return { ...current, can_publish: !locked }
  })
  await page.openFeed({ detail: { id: 'group' } })
  page.openTopicReplacement()
  assert.equal(page.data.topicPickerOpen, true)
  assert.equal(page.data.todayTopic.content, current.content)
  page.cancelTodayTopic()
  assert.equal(page.data.topicPickerOpen, false)
  page.openTopicReplacement()
  await page.drawTodayTopic()
  page.selectDrawnTopic({ detail: { index: 0 } })
  await page.publishTodayTopic()
  assert.equal(page.data.topicPickerOpen, false)
  assert.equal(page.data.todayTopic.content, current.content)
  assert.equal(page.data.todayTopic.can_publish, false)
  assert.deepEqual(toast.mock.calls[0].arguments, [error])
  page.openTopicReplacement()
  assert.equal(page.data.topicPickerOpen, false)
})

test('Today lists both notes from the same author and uses separate editor contexts', async t => {
  const storage = new Map()
  const originalWx = global.wx
  t.after(() => { global.wx = originalWx })
  global.wx = {
    ...originalWx,
    getStorageSync: key => storage.get(key),
    setStorageSync: (key, value) => storage.set(key, value)
  }
  const date = beijingTodayKey()
  const topic = { local_date: date, content: '今天最难的是哪一步？' }
  const checkin = { id: 'mine', local_date: date, content: '我的记录', image_urls: [] }
  const project = { id: 'group', my_checkin: checkin }
  const replies = [
    { ...checkin, user: { id: 'me' }, created_at: date + 'T10:00:00Z' },
    { id: 'reply', kind: 'topic', topic, content: '练到最后一组', image_urls: [], note_revision: 'revision',
      user: { id: 'me' }, created_at: date + 'T11:00:00Z' }
  ]
  const page = makePage(todayPage, { projects: [project], activeCard: [project] })
  page.getTabBar = () => null
  t.mock.method(api, 'request', async path => path.endsWith('/today-topic')
    ? { ...topic, can_link_notes: true } : replies)
  await page.openFeed({ detail: { id: 'group' } })
  assert.deepEqual(page.data.feedPosts.map(item => item.id), ['mine', 'reply'])
  assert.equal(page.data.feedPosts[1].isTodayMine, true)
  assert.equal(page.data.canWriteTopicNote, true)

  page.editNote()
  assert.equal(page.data.noteEditor.id, 'mine')
  assert.equal(page.data.noteEditor.topic, undefined)
  page.closeNoteEditor()
  page.writeTopicNote()
  assert.equal(page.data.noteEditor.id, '')
  assert.deepEqual(page.data.noteEditor.topic, { ...topic, project_id: 'group' })
})

test('voting places the user avatar beneath the side they chose', async t => {
  const date = beijingTodayKey()
  const person = { id: 'me', nickname: '我', avatar_url: 'https://example.com/me.png' }
  const topic = { local_date: date, content: '今天还想继续练习吗？' }
  const sides = [
    { side: 'for', option: '是', count: 0, voters: [] },
    { side: 'against', option: '否', count: 0, voters: [] }
  ]
  const page = makePage(todayPage, { feedOpen: true, feedProject: { id: 'group' }, todayTopic: topic })
  page.showTopicVote({ can_vote: true, my_side: null, sides }, { thumbnails: new Map() })
  assert.deepEqual(page.data.topicVote.sides.map(side => side.percent), [0, 0])
  assert.equal(page.data.topicVote.split, 50)
  assert.equal(page.data.topicVote.hasVotes, false)
  const request = t.mock.method(api, 'request', async (_, __, { side }) => ({
    can_vote: true, my_side: side,
    sides: side === 'for'
      ? [{ ...sides[0], count: 1, voters: [person] }, { ...sides[1], count: 2 }]
      : [sides[0], { ...sides[1], count: 3, voters: [person] }]
  }))
  await page.castTopicVote({ currentTarget: { dataset: { side: 'for' } } })
  assert.deepEqual(request.mock.calls[0].arguments, ['/projects/group/today-topic/vote', 'PUT', { ...topic, side: 'for' }])
  assert.equal(page.data.topicVote.my_side, 'for')
  assert.deepEqual(page.data.topicVote.sides.map(side => side.percent), [33, 67])
  assert.equal(page.data.topicVote.split, 33)
  assert.equal(page.data.topicVote.hasVotes, true)
  assert.equal(page.data.topicVote.sides[0].voters[0].avatar, person.avatar_url)
  assert.deepEqual(page.data.topicVote.sides[1].voters, [])

  await page.castTopicVote({ currentTarget: { dataset: { side: 'against' } } })
  assert.deepEqual(request.mock.calls[1].arguments, ['/projects/group/today-topic/vote', 'PUT', { ...topic, side: 'against' }])
  assert.equal(page.data.topicVote.my_side, 'against')
  assert.deepEqual(page.data.topicVote.sides.map(side => side.percent), [0, 100])
  assert.equal(page.data.topicVote.split, 0)
  assert.deepEqual(page.data.topicVote.sides[0].voters, [])
  assert.equal(page.data.topicVote.sides[1].voters[0].avatar, person.avatar_url)
})

test('custom topic selection opens the quota page at zero and publishes only once with a balance', async t => {
  const oldWx = global.wx
  const navigated = []
  global.wx = { navigateTo: ({ url }) => navigated.push(url) }
  t.after(() => { global.wx = oldWx })
  const date = beijingTodayKey()
  const page = makePage(todayPage, { feedOpen: true, feedProject: { id: 'group' },
    todayTopic: { local_date: date, can_publish: true, can_create_custom: true }, topicQuota: { remaining: 0 } })
  page.openCustomTopic()
  assert.deepEqual(navigated, ['/pages-account/topic-quota/index'])
  page.setData({ topicQuota: { remaining: 1 } })
  page.openCustomTopic()
  assert.equal(page.data.customTopicOpen, true)
  page.setCustomTopicText({ detail: { value: '  今天有什么想坚持的事？  ' } })
  const published = { local_date: date, content: '今天有什么想坚持的事？', can_publish: false }
  const request = t.mock.method(api, 'request', async () => published)
  page.toggleTopicVote({ detail: { value: true } })
  const typeOption = (index, value) => page.setTopicVoteOption({ currentTarget: { dataset: { index } }, detail: { value } })
  typeOption(0, ' 继续 ')
  typeOption(1, '继续')
  await page.publishCustomTopic()
  assert.equal(request.mock.callCount(), 0)
  assert.match(page.data.topicError, /两个不同/)
  typeOption(1, '调整计划')
  await Promise.all([page.publishCustomTopic(), page.publishCustomTopic()])
  assert.equal(request.mock.callCount(), 1)
  assert.deepEqual(request.mock.calls[0].arguments, [
    '/projects/group/today-topic/custom', 'POST', { local_date: date, content: published.content, vote_options: ['继续', '调整计划'] }
  ])
  assert.equal(page.data.customTopicOpen, false)
  assert.equal(page.data.topicVoteDraft, null)
  assert.equal(page.data.todayTopic.content, published.content)
})

test('the quota page draws from six themes and switches on entry but not on retry', async t => {
  let draw = 0
  t.mock.method(Math, 'random', () => draw)
  const themes = Array.from({ length: 6 }, (_, index) => {
    draw = (index + .5) / 6
    return randomQuotaTheme(null)
  })
  assert.deepEqual(themes, [0, 1, 2, 3, 4, 5])
  draw = 0
  const previousWx = global.wx
  global.wx = { setNavigationBarColor() {}, setBackgroundColor() {} }
  t.after(() => { global.wx = previousWx })
  t.mock.method(api, 'request', async () => ({ unlimited: true, remaining: 0, qualifying_days: 0, days_required: 5 }))
  const page = makePage(topicQuotaPage)
  await page.onShow()
  const first = page.data.theme
  await page.load()
  assert.equal(page.data.theme, first)
  await page.onShow()
  assert.notEqual(page.data.theme, first)
})

test('an unlimited topic quota with zero regular balance can open the editor and publish', async t => {
  const date = beijingTodayKey()
  const page = makePage(todayPage, { feedOpen: true, feedProject: { id: 'group' },
    todayTopic: { local_date: date, can_publish: true, can_create_custom: true },
    topicQuota: { remaining: 0, unlimited: true } })
  const published = { local_date: date, content: '今天想聊什么？', can_publish: false }
  const request = t.mock.method(api, 'request', async () => published)
  page.openCustomTopic()
  assert.equal(page.data.customTopicOpen, true)
  page.setCustomTopicText({ detail: { value: published.content } })
  await page.publishCustomTopic()
  assert.equal(request.mock.callCount(), 1)
  assert.equal(page.data.todayTopic.content, published.content)
})

test('turning off today topics skips topic requests and still loads the check-in timeline', async t => {
  const previousWx = global.wx
  const stored = new Map()
  global.wx = { getStorageSync: key => stored.get(key), setStorageSync: (key, value) => stored.set(key, value) }
  t.after(() => { global.wx = previousWx })
  const settings = makePage(settingsPage)
  settings.changeTodayTopic({ detail: { value: false } })
  assert.equal(settings.data.todayTopicVisible, false)
  const page = makePage(todayPage, { projects: [{ id: 'group' }] })
  page.getTabBar = () => null
  const request = t.mock.method(api, 'request', async () => [])
  await page.openFeed({ detail: { id: 'group' } })
  assert.deepEqual(request.mock.calls.map(call => call.arguments[0]), [
    '/projects/group/checkins?day=' + beijingTodayKey() + '&include_deleted_posts=true'
  ])
  assert.equal(page.data.todayTopic, null)
  assert.equal(page.data.topicVote, null)
})

test('today edits the check-in from the selected card or the open drawer in place', async () => {
  const active = { id: 'active', my_checkin: { id: 'active-checkin', post_deleted: true } }
  const drawer = { id: 'drawer', my_checkin: { id: 'drawer-checkin' } }
  const page = makePage(todayPage, { activeCard: [active], feedOpen: true, feedProject: drawer })
  const reloads = []
  page.visible = true
  page.load = async () => { reloads.push('cards') }
  page.loadDrawer = async () => { reloads.push('drawer') }

  page.editNote()
  assert.deepEqual(page.data.noteEditor, { id: 'active-checkin', projectId: 'active' })
  page.closeNoteEditor()
  page.onDrawerEdit({ detail: { id: 'drawer-checkin' } })
  assert.deepEqual(page.data.noteEditor, { id: 'drawer-checkin', projectId: '' })
  await page.onNoteSaved()
  assert.equal(page.data.noteEditor, null)
  assert.deepEqual(reloads, ['cards', 'drawer'])
})

test('saving from the project card opens its timeline with the saved note ready to place', async () => {
  const active = { id: 'active', my_checkin: { id: 'saved-note' } }
  const page = makePage(todayPage, { activeCard: [active], projects: [active], noteEditor: { id: 'saved-note' } })
  page.visible = true
  page.load = async () => {}
  let opened = false
  page.openFeed = event => {
    opened = true
    assert.deepEqual(event.detail, { id: 'active' })
    assert.equal(page.pendingNoteId, 'saved-note')
    assert.equal(page.data.noteEditor, null)
  }
  await page.onNoteSaved({ detail: { id: 'saved-note' } })
  assert.equal(opened, true)
})

test('the habit calendar starts on Sunday and marks only this habit', () => {
  const state = calendarState(2026, 10, entries, 'habit-a', '2026-10-29')
  assert.equal(state.cells[0].date, '2026-09-27')
  assert.equal(state.cells[0].outMonth, true)
  assert.equal(state.cells[4].day, 1)
  assert.equal(state.cells.find(cell => cell.date === '2026-10-29').checked, true)
  assert.equal(state.cells.find(cell => cell.date === '2026-10-28').checked, false)
  assert.equal(state.selectedEntry.id, 'a')
  assert.equal(state.activeDays, 2)
})

test('the statistics menu uses the dock boundary and closes the previous menu', () => {
  const page = makePage(statisticsPage)
  const calls = []
  const active = { data: { post: { id: 'a' } }, fitMenuAbove: (...args) => calls.push(args) }
  const other = { data: { post: { id: 'b' } }, closeMenu: () => calls.push('closed') }
  page.selectAllComponents = selector => {
    assert.equal(selector, '.timeline-post')
    return [active, other]
  }
  page.getTabBar = () => ({ measureBounds: callback => callback({ top: 600 }) })
  page.onMomentMenuOpen({ detail: { id: 'a', version: 1 } })
  assert.deepEqual(calls, ['closed', [600, 1]])
})

test('statistics timeline resets to Beijing today and loads independently of the cards', async () => {
  const page = makePage(statisticsPage, { year: 2026, month: 10, selectedDate: '2026-10-29' })
  let requestedDay
  page.loadDayPosts = date => { requestedDay = date }
  const originalRequest = api.request
  const paths = []
  api.request = async path => { paths.push(path); return path.endsWith(beijingTodayKey().slice(0, 7)) ? entries : [] }
  try {
    await page.load()
    const today = beijingTodayKey()
    assert.ok(paths.includes(`/me/checkins?month=${today.slice(0, 7)}`))
    assert.deepEqual(page.entries, entries)
    assert.equal(page.data.entries, undefined)
    assert.equal(page.data.selectedDate, today)
    assert.equal(requestedDay, today)
    assert.equal(page.data.loading, false)
  } finally { api.request = originalRequest }
})

test('today progress counts only projects in the daily plan and leaves room for unsettled projects', async () => {
  const page = makePage(statisticsPage)
  const today = beijingTodayKey()
  const originalRequest = api.request
  page.loadDayPosts = () => {}
  api.request = async path => path === '/me/plan/projects?include_expired=true&include_missed=true' ? [
    { id: 'done', included: true },
    { id: 'skipped', included: true },
    { id: 'pending', included: false, included_dates: [today] },
    { id: 'outside', included: true, excluded_dates: [today] }
  ] : path === '/me/checkins?month=' + today.slice(0, 7) ? [
    { date: today, project_id: 'done' },
    { date: today, project_id: 'done' },
    { date: today, project_id: 'skipped', skipped: true },
    { date: today, project_id: 'outside' }
  ] : []
  try {
    await page.load()
    const cell = page.data.week.find(day => day.key === today)
    assert.equal(Math.round(cell.checkinPercent), 33)
    assert.equal(Math.round(cell.progressPercent), 67)
    assert.equal(page.data.dayCount, 3)
  } finally { api.request = originalRequest }
})

test('historical progress uses the plan effective on that date, including missed one-time items', async t => {
  const date = '2026-10-01'
  const page = makePage(statisticsPage)
  page.loadDayPosts = () => {}
  t.mock.method(api, 'request', async path => {
    if (path === '/me/plan/projects?include_expired=true&include_missed=true') return [
      { id: 'done', history: [
        { effective_date: date, included: true, schedule: { mode: 'daily' } },
        { effective_date: '2026-10-02', included: false }
      ] },
      { id: 'skipped', included: true },
      { id: 'missed', included: true, today_only: date },
      { id: 'timed-missed', included: false, included_dates: [date] },
      { id: 'outside', included: true, excluded_dates: [date] }
    ]
    if (path === '/me/checkins?month=2026-10') return [
      { date, project_id: 'done', skipped: true },
      { date, project_id: 'done' },
      { date, project_id: 'done' },
      { date, project_id: 'skipped', skipped: true },
      { date, project_id: 'outside' }
    ]
    return []
  })

  await page.load(date)

  const cell = page.data.week.find(day => day.key === date)
  assert.equal(cell.plannedCount, 4)
  assert.equal(cell.checkinPercent, 25)
  assert.equal(cell.progressPercent, 50)
  assert.equal(page.data.dayCount, 3)
  assert.equal(page.data.week.find(day => day.key === '2026-10-02').plannedCount, 2)
})

test('historical progress excludes delisted dates and resumes on the restoration day', async t => {
  const page = makePage(statisticsPage)
  page.loadDayPosts = () => {}
  t.mock.method(api, 'request', async path => {
    if (path.includes('/me/plan/projects')) return [{ id: 'reading', included: true,
      delisted_periods: [{ start: '2026-09-30', end: '2026-10-02' }, { start: '2026-10-04', end: null }] }]
    if (path.endsWith('2026-09')) return [{ project_id: 'reading', date: '2026-09-29' },
      { project_id: 'reading', date: '2026-09-30' }]
    return []
  })
  await page.load('2026-10-01')
  const day = key => page.data.week.find(cell => cell.key === key)
  assert.equal(day('2026-09-29').checkinPercent, 100)
  assert.equal(day('2026-09-30').checkinPercent, 100)
  assert.equal(day('2026-10-01').plannedCount, 0)
  assert.equal(day('2026-10-02').plannedCount, 1)
  assert.equal(day('2026-10-04').plannedCount, 0)
})

test('statistics calendar shows activity across a month boundary', async () => {
  const page = makePage(statisticsPage)
  page.loadDayPosts = date => assert.equal(date, '2026-10-01')
  const september = [{ date: '2026-09-30' }]
  const october = [{ date: '2026-10-01', skipped: true }]
  const originalRequest = api.request
  api.request = async path => {
    if (path === '/me/plan/projects?include_expired=true&include_missed=true') return []
    if (path === '/me/checkins?month=2026-09') return september
    assert.equal(path, '/me/checkins?month=2026-10')
    return october
  }
  try {
    await page.selectDay({ currentTarget: { dataset: { date: '2026-10-01' } } })
    assert.equal(page.data.selectedMonth, '2026-10')
    assert.equal(page.data.selectedDate, '2026-10-01')
    assert.equal(page.data.week.find(day => day.key === '2026-09-30').checkinCount, 1)
    assert.equal(page.data.week.find(day => day.key === '2026-10-01').skippedCount, 1)
  } finally { api.request = originalRequest }
})

test('personal calendar marks any checked project and counts each date only once', () => {
  const state = calendarState(2026, 10, entries, null, '2026-10-29')
  assert.equal(state.activeDays, 2)
  assert.equal(state.cells.find(cell => cell.date === '2026-10-30').checked, true)
  assert.equal(state.cells.find(cell => cell.date === '2026-10-29').checked, true)
})

test('calendar changes month and selected day', () => {
  const page = makePage(habitDetailPage, { year: 2026, month: 10, projectId: 'habit-a',
    selectedDate: '2026-10-29', entries })
  let requested
  let requestedDay
  page.loadMonth = (...args) => { requested = args }
  page.loadDayPosts = date => { requestedDay = date }
  page.selectDay({ currentTarget: { dataset: { date: '2026-10-30' } } })
  assert.equal(page.data.selectedEntry.id, 'c')
  assert.equal(requestedDay, '2026-10-30')
  page.shiftMonth({ currentTarget: { dataset: { delta: -1 } } })
  assert.deepEqual(requested, [2026, 9, '2026-09-01'])
  page.selectDay({ currentTarget: { dataset: { date: '2026-09-30' } } })
  assert.deepEqual(requested, [2026, 9, '2026-09-30'])
})

test('timeline posts are loaded for the requested date', async () => {
  const date = '2020-01-02'
  const page = makePage(statisticsPage, { selectedDate: date, entries: [{ id: 'post-1', project_id: 'habit-a', date }] })
  let path = ''
  api.request = async value => {
    path = value
    return [{ id: 'post-1', user: { id: 'u1', nickname: 'lct', avatar_url: '' },
      content: '练了', image_urls: [], note_private: false, created_at: '2020-01-02T10:00:00+08:00' }]
  }
  await page.loadDayPosts(date)
  assert.equal(path, '/me/checkins/day?day=2020-01-02')
  assert.equal(page.data.dayPosts[0].content, '练了')
  assert.equal(page.data.dayLoading, false)
})

test('date statistics only allows sharing eligible records from today', async () => {
  const today = '2026-10-30'
  const yesterday = '2026-10-29'
  const entries = [
    { id: 'today-shareable', date: today, can_share_checkins: true },
    { id: 'today-private', date: today },
    { id: 'yesterday-post', date: yesterday, can_share_checkins: true },
    { id: 'yesterday-record', date: yesterday, shareable: true }
  ].map(entry => ({ ...entry, project_id: 'habit-a' }))
  const page = makePage(statisticsPage, { today, selectedDate: today, entries })
  api.request = async path => entries.filter(entry => path.endsWith(`day=${entry.date}`) && entry.id !== 'yesterday-record')
    .map(entry => ({ id: entry.id, user: { nickname: 'lct' }, image_urls: [] }))

  await page.loadDayPosts(today)
  assert.equal(page.data.dayPosts.find(post => post.id === 'today-shareable').shareable, true)
  assert.equal(page.data.dayPosts.find(post => post.id === 'today-private').shareable, false)

  page.setData({ selectedDate: yesterday })
  await page.loadDayPosts(yesterday)
  assert.deepEqual(page.data.dayPosts.map(post => post.shareable), [false, false])
  assert.equal(page.data.dayPosts.find(post => post.id === 'yesterday-record').recordOnly, true)
})

test('a slow earlier day cannot replace the newly selected day activity', async () => {
  const page = makePage(statisticsPage, { selectedDate: '2020-01-01', entries: [
    { id: 'earlier', project_id: 'habit-a', date: '2020-01-01' },
    { id: 'newer', project_id: 'habit-a', date: '2020-01-02' }] })
  let finishEarlier
  api.request = path => path.endsWith('day=2020-01-01')
    ? new Promise(resolve => { finishEarlier = resolve })
    : Promise.resolve([{ id: 'newer', user: { id: 'u1', nickname: 'lct', avatar_url: '' },
      content: '第二天', image_urls: [], note_private: false, created_at: '2020-01-02T10:00:00+08:00' }])
  const earlier = page.loadDayPosts('2020-01-01')
  page.setData({ selectedDate: '2020-01-02', selectedEntry: { id: 'newer' } })
  await page.loadDayPosts('2020-01-02')
  finishEarlier([])
  await earlier
  assert.equal(page.data.dayPosts[0].id, 'newer')
})

test('today returns to the current month after browsing history', () => {
  const page = makePage(habitDetailPage, { year: 2025, month: 9, projectId: 'habit-a' })
  let requested
  page.loadMonth = (...args) => { requested = args }
  page.goToday()
  const today = beijingTodayKey()
  assert.deepEqual(requested, [Number(today.slice(0, 4)), Number(today.slice(5, 7)), today])
})


test('future dates do not change the selected day or request activity', () => {
  const page = makePage(habitDetailPage, { year: 2026, month: 10, projectId: 'habit-a', selectedDate: '2026-10-29', entries })
  let requested = false
  page.loadDayPosts = () => { requested = true }
  page.selectDay({ currentTarget: { dataset: { date: '2099-12-31' } } })
  assert.equal(page.data.selectedDate, '2026-10-29')
  assert.equal(requested, false)
})


test('calendar reports a load failure instead of showing the no-records state', async () => {
  const page = makePage(statisticsPage, { year: 2026, month: 10, selectedDate: '2026-10-29' })
  const originalRequest = api.request
  api.request = async () => { throw new Error('offline') }
  try {
    await page.load()
    assert.equal(page.data.loading, false)
    assert.equal(page.data.loadError, true)
  } finally { api.request = originalRequest }
})

test('Beijing date and time stay stable outside the device timezone', () => {
  const nearMidnightUtc = Date.UTC(2026, 9, 31, 16, 30)
  assert.equal(beijingTodayKey(nearMidnightUtc), '2026-11-01')
  assert.equal(beijingTimeText('2026-10-31T16:30:00Z'), '00:30')
})


test('tab entry paints the statistics and timeline loading states before starting requests', () => {
  const page = makePage(statisticsPage, { loading: false })
  let afterPaint
  let loads = 0
  let statsLoads = 0
  global.wx = { nextTick(callback) { afterPaint = callback } }
  page.load = () => { loads++ }
  page.loadStats = () => { statsLoads++ }
  try {
    page.onShow()
    assert.equal(page.data.loading, true)
    assert.equal(loads, 0)
    assert.equal(statsLoads, 0)
    afterPaint()
    assert.equal(loads, 1)
    assert.equal(statsLoads, 1)
  } finally { delete global.wx }
})


test('the date-card controls keep the calendar selection and month-jump behavior', () => {
  const page = makePage(habitDetailPage, { year: 2026, month: 10, projectId: 'habit-a', selectedDate: '2026-10-29', entries })
  let day, month
  page.selectDay = event => { day = event.currentTarget.dataset.date }
  page.loadMonth = (...args) => { month = args }
  page.onCalendarDate({ detail: { date: '2026-10-28' } })
  assert.equal(day, '2026-10-28')
  page.onCalendarMonth({ detail: { year: 2025, month: 12 } })
  assert.deepEqual(month, [2025, 12, '2025-12-01'])
  page.onCalendarMonth({ detail: { year: 2025, month: 13 } })
  assert.deepEqual(month, [2025, 12, '2025-12-01'])
})

test('a failed month load retains the previous calendar and retries the requested month', async () => {
  const page = makePage(habitDetailPage, { year: 2026, month: 10, projectId: 'habit-a', selectedDate: '2026-10-29', entries })
  const original = api.request
  let failed = true
  api.request = async () => { if (failed) throw new Error('offline'); return [] }
  page.loadDayPosts = () => {}
  try {
    await page.loadMonth(2026, 9, '2026-09-01')
    assert.equal(page.data.month, 10)
    assert.ok(page.data.monthError)
    assert.equal(page.data.calendarLoading, false)
    failed = false
    await page.retryCalendarMonth()
    assert.equal(page.data.month, 9)
    assert.equal(page.data.monthError, '')
  } finally { api.request = original }
})
const ownPost = (id, time) => ({ id, user: { id: 'me', nickname: '我', avatar_url: '' }, content: '今日记录', image_urls: [], created_at: time })

test('daily records include all checked projects, exclude other people, and keep deleted posts as check-ins', async () => {
  const page = makePage(statisticsPage, { selectedDate: '2026-10-29', entries: [
    { id: 'own-a', project_id: 'a', project_title: '练了么', date: '2026-10-29' },
    { id: 'own-b', project_id: 'b', project_title: '读了么', date: '2026-10-29' },
    { id: 'deleted', project_id: 'c', project_title: '走了么', date: '2026-10-29', created_at: '2026-10-29T02:00:00Z' },
    { id: 'other-day', project_id: 'd', date: '2026-10-28' }
  ] })
  const paths = []
  api.request = async path => {
    paths.push(path)
    return [ownPost('someone-else', '2026-10-29T06:00:00Z'), ownPost('own-a', '2026-10-29T03:00:00Z'),
      ownPost('own-b', '2026-10-29T01:00:00Z'), { ...ownPost('deleted', '2026-10-29T02:00:00Z'), post_deleted: true }]
  }
  await page.loadDayPosts('2026-10-29')
  assert.deepEqual(page.data.dayPosts.map(post => post.id), ['own-b', 'deleted', 'own-a'])
  assert.equal(page.data.dayPosts[1].recordOnly, true)
  assert.equal(page.data.dayPosts[1].project_title, '走了么')
  assert.equal(page.data.dayPosts[1].timeText, '10:00')
  assert.deepEqual(paths, ['/me/checkins/day?day=2026-10-29'])
})

test('an empty selected day remains usable and does not request project feeds', async () => {
  const page = makePage(statisticsPage, { selectedDate: '2026-10-28', entries })
  api.request = async () => { throw new Error('must not request') }
  await page.loadDayPosts('2026-10-28')
  assert.deepEqual(page.data.dayPosts, [])
  assert.equal(page.data.dayError, false)
  assert.equal(page.data.dayLoading, false)
})

test('failed daily records can be retried without leaking another date', async () => {
  const page = makePage(statisticsPage, { selectedDate: '2026-10-29', entries })
  api.request = async () => { throw new Error('offline') }
  await page.loadDayPosts('2026-10-29')
  assert.equal(page.data.dayError, true)
  api.request = async () => []
  await page.loadDayPosts('2026-10-29')
  assert.equal(page.data.dayError, false)
  assert.equal(page.data.dayPosts.length, 2)
  assert.ok(page.data.dayPosts.every(post => post.recordOnly))
})

test('week and month arrows and the current-period reset work across New Year', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2021-01-08T04:00:00Z') })
  const page = makePage(statisticsPage)
  const requests = []
  t.mock.method(api, 'request', async path => {
    requests.push(path)
    if (path === '/me/statistics/projects') return [{ id: 'a', title: '阅读', total_days: 3 }]
    if (path === '/me/checkins?month=2020-12') return [{ project_id: 'a', date: '2020-12-31' }]
    if (path === '/me/checkins?month=2021-01') return [
      { project_id: 'a', date: '2021-01-01' }, { project_id: 'a', date: '2021-01-08' }
    ]
    throw new Error(path)
  })

  await page.loadStats()
  assert.equal(page.data.statsWeekTitle, '2021年第1周')
  assert.equal(page.data.statsCanNext, false)
  await page.shiftStatsWindow({ detail: { delta: -1 } })
  assert.equal(page.data.statsWeekTitle, '2020年第53周')
  assert.equal(page.data.statsWeekLabel, '12月28日–1月3日')
  assert.equal(page.data.habits[0].weekCompletedDays, 2)
  assert.equal(page.data.statsCanNext, true)
  await page.shiftStatsWindow({ detail: { delta: 1 } })
  assert.equal(page.data.statsWeekTitle, '2021年第1周')
  assert.equal(page.data.habits[0].weekCompletedDays, 1)
  await page.shiftStatsWindow({ detail: { delta: -1 } })
  await page.resetStatsWindow()
  assert.equal(page.data.statsWeekTitle, '2021年第1周')
  assert.equal(page.data.statsCanNext, false)

  await page.selectStatsPeriod({ detail: { period: 'month' } })
  await page.shiftStatsWindow({ detail: { delta: -1 } })
  assert.equal(page.data.statsMonthLabel, '2020年12月')
  assert.equal(page.data.statsMonthDays.find(day => day.date === '2020-12-31').complete, 1)
  assert.equal(page.data.habits[0].monthCompletedDays, 1)
  await page.shiftStatsWindow({ detail: { delta: 1 } })
  assert.equal(page.data.statsMonthLabel, '2021年1月')
  assert.equal(page.data.habits[0].monthCompletedDays, 2)
  assert.equal(page.data.statsCanNext, false)
  await page.shiftStatsWindow({ detail: { delta: 1 } })
  assert.equal(page.data.statsMonthLabel, '2021年1月')
  await page.shiftStatsWindow({ detail: { delta: -1 } })
  await page.resetStatsWindow()
  assert.equal(page.data.statsMonthLabel, '2021年1月')
  assert.equal(page.data.habits[0].monthCompletedDays, 2)
  assert.equal(page.data.statsCanNext, false)
  assert.deepEqual(requests, ['/me/statistics/projects', '/me/checkins?month=2021-01', '/me/checkins?month=2020-12'])
})

test('annual statistics load on demand and expand a month with its own daily details', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-03-18T04:00:00Z') })
  const page = makePage(statisticsPage)
  const requests = []
  t.mock.method(api, 'request', async path => {
    requests.push(path)
    if (path === '/me/statistics/projects') return [{ id: 'a', title: '阅读', total_days: 3 }]
    const records = {
      '/me/checkins?month=2026-01': [{ project_id: 'a', date: '2026-01-04' }],
      '/me/checkins?month=2026-02': [{ project_id: 'a', date: '2026-02-09', skipped: true }],
      '/me/checkins?month=2026-03': [{ project_id: 'a', date: '2026-03-18', duration_seconds: 60 },
        { project_id: 'a', date: '2026-03-19' }]
    }
    assert.ok(path in records, path)
    return records[path]
  })

  await page.loadStats()
  assert.deepEqual(requests, ['/me/statistics/projects', '/me/checkins?month=2026-03'])
  await page.selectStatsPeriod({ detail: { period: 'year' } })
  assert.equal(page.data.statsYearError, false)
  assert.equal(page.data.statsYearMonths.length, 12)
  assert.equal(page.data.statsYearMonths[3].future, true)
  assert.equal(page.data.habits[0].yearCompletedDays, 2)
  assert.equal(page.data.statsYearMonths[1].days.find(day => day.date === '2026-02-09').completed, 0)

  page.selectStatsYearMonth({ detail: { month: '2026-02' } })
  assert.equal(page.data.statsPeriod, 'month')
  assert.equal(page.data.statsWindowAnchor, '2026-02-01')
  assert.equal(page.data.statsMonthDays.find(day => day.date === '2026-02-09').skippedProjects[0].id, 'a')
  assert.equal(page.data.habits[0].monthCompletedDays, 0)
  page.selectStatsPeriod({ detail: { period: 'week' } })
  assert.equal(page.data.statsWeekTitle, '2026年第12周')
  assert.equal(page.data.habits[0].monthCompletedDays, 1)
  await page.selectStatsPeriod({ detail: { period: 'year' } })
  assert.equal(page.data.statsYearMonths.find(month => month.current).month, '2026-03')
  assert.equal(requests.length, 4)
})

test('statistics load independently of the timeline date', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-11-25T04:00:00Z') })
  const page = makePage(statisticsPage)
  const original = api.request
  api.request = async path => {
    if (path.startsWith('/me/checkins?month=')) {
      const month = beijingTodayKey().slice(0, 7)
      assert.equal(path, '/me/checkins?month=' + month)
      return [{ project_id: 'a', date: month + '-02' }, { project_id: 'a', date: month + '-23' }, { project_id: 'a', date: month + '-24', skipped: true },
        { project_id: 'a', date: month + '-25', duration_seconds: 60 },
        { project_id: 'a', date: month + '-26' }]
    }
    assert.equal(path, '/me/statistics/projects')
    return [{ id: 'a', total_days: 5, current_streak: 2, month_days: 3, first_date: '2026-10-01', latest_date: '2026-11-03' },
      { id: 'unused', total_days: 0 }]
  }
  page.setData({ selectedDate: '2026-10-29' })
  try {
    await page.loadStats()
    assert.equal(page.data.habits.length, 1)
    const { weekMarks, weekCompletedDays } = page.data.habits[0]
    assert.deepEqual(weekMarks.map(mark => mark.weekday), ['一', '二', '三', '四', '五', '六', '日'])
    assert.deepEqual(weekMarks.map(mark => mark.state), ['complete', 'skipped', 'timed', 'future', 'future', 'future', 'future'])
    assert.deepEqual(weekMarks.filter(mark => mark.isToday).map(mark => mark.date), ['2026-11-25'])
    assert.equal(weekCompletedDays, 2)
    assert.deepEqual(page.data.statsDays.map(({ complete, timed, skipped, future }) => [complete, timed, skipped, future]), [
      [1, 0, 0, false], [0, 0, 1, false], [0, 1, 0, false],
      [0, 0, 0, true], [0, 0, 0, true], [0, 0, 0, true], [0, 0, 0, true]
    ])
    assert.deepEqual(page.data.statsDays.map(day => day.projects.map(project => project.id)),
      [['a'], [], ['a'], [], [], [], []])
    assert.equal(page.data.statsDays[1].skippedProjects[0].id, 'a')
    assert.equal(page.data.statsDays[2].projects[0].state, 'timed')
    assert.equal(page.data.statsMonthDays.find(day => day.date === '2026-11-02').complete, 1)
    assert.equal(page.data.statsMonthDays.find(day => day.date === '2026-11-26').complete, 0)
    assert.equal(page.data.habits[0].monthCompletedDays, 3)
    page.selectStatsPeriod({ detail: { period: 'month' } })
    assert.equal(page.data.statsPeriod, 'month')
    assert.equal(page.data.selectedDate, '2026-10-29')
    assert.equal(page.data.statsWeekLabel, '11月23日–29日')
    assert.equal(page.data.statsLoading, false)
    api.request = async () => { throw new Error('offline') }
    await page.loadStats()
    assert.equal(page.data.statsError, true)
    assert.equal(page.data.loadError, false)
    api.request = async () => []
    await page.loadStats()
    assert.equal(page.data.statsError, false)
    assert.deepEqual(page.data.habits, [])
  } finally { api.request = original }
})

test('statistics cards sort by completed days this week, excluding skips', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-11-25T04:00:00Z') })
  t.mock.method(api, 'request', async path => path === '/me/statistics/projects' ? [
    { id: 'historical', total_days: 80, month_days: 18 },
    { id: 'weekly', total_days: 12, month_days: 4 },
    { id: 'tied', total_days: 9, month_days: 4 }
  ] : [
    { project_id: 'historical', date: '2026-11-22' },
    { project_id: 'historical', date: '2026-11-24', skipped: true },
    { project_id: 'weekly', date: '2026-11-24' },
    { project_id: 'tied', date: '2026-11-25' }
  ])
  const page = makePage(statisticsPage)
  await page.loadStats()
  assert.deepEqual(page.data.habits.map(habit => habit.id), ['weekly', 'tied', 'historical'])
})

test('statistics project cards include both months of the current Beijing week and count each day once', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-10-31T17:00:00Z') })
  const request = t.mock.method(api, 'request', async path => {
    if (path === '/me/statistics/projects') return [{ id: 'a', total_days: 2 }]
    if (path.endsWith('2026-10')) return [
      { project_id: 'a', date: '2026-10-31', skipped: true },
      { project_id: 'a', date: '2026-10-31' },
      { project_id: 'a', date: '2026-10-31', duration_seconds: 60 }
    ]
    return [{ project_id: 'a', date: '2026-11-01' }]
  })
  const page = makePage(statisticsPage)
  await page.loadStats()
  assert.deepEqual(request.mock.calls.map(call => call.arguments[0]),
    ['/me/statistics/projects', '/me/checkins?month=2026-10', '/me/checkins?month=2026-11'])
  const { weekMarks, weekCompletedDays } = page.data.habits[0]
  assert.equal(weekMarks[0].date, '2026-10-26')
  assert.deepEqual(weekMarks.slice(5).map(mark => mark.state), ['timed', 'complete'])
  assert.equal(weekCompletedDays, 2)
  assert.equal(page.data.statsWeekLabel, '10月26日–11月1日')
})

test('opening a statistics card navigates to the corresponding habit calendar', t => {
  const page = makePage(statisticsPage, { habits: [{ id: 'habit-a' }, { id: 'habit-b' }] })
  const navigateTo = t.mock.fn()
  global.wx = { navigateTo }
  try {
    page.openHabit({ currentTarget: { dataset: { id: 'habit-b' } } })
    page.openHabit({ currentTarget: { dataset: { id: 'missing' } } })
    assert.equal(navigateTo.mock.callCount(), 1)
    assert.deepEqual(navigateTo.mock.calls[0].arguments, [{ url: '/pages-history/habit-detail/habit-detail?id=habit-b' }])
  } finally { delete global.wx }
})

test('leaving the calendar ignores late statistics responses', async () => {
  const page = makePage(statisticsPage)
  const original = api.request
  let finish
  api.request = path => path === '/me/statistics/projects' ? new Promise(resolve => { finish = resolve }) : Promise.resolve([])
  try {
    const loading = page.loadStats()
    await new Promise(resolve => setImmediate(resolve))
    page.onHide()
    finish([{ id: 'late', total_days: 1 }])
    await loading
    assert.deepEqual(page.data.habits, [])
  } finally { api.request = original }
})

test('pull to refresh waits for both calendar records and statistics', async () => {
  const page = makePage(statisticsPage)
  let finishRecords, finishStats
  let stopped = false
  page.load = () => new Promise(resolve => { finishRecords = resolve })
  page.loadStats = () => new Promise(resolve => { finishStats = resolve })
  global.wx = { stopPullDownRefresh() { stopped = true } }
  try {
    const refreshing = page.onPullDownRefresh()
    finishRecords()
    await new Promise(resolve => setImmediate(resolve))
    assert.equal(stopped, false)
    finishStats()
    await refreshing
    assert.equal(stopped, true)
  } finally { delete global.wx }
})

test('record-only calendar items remain renderable on the timeline without inventing a time', async () => {
  const page = makePage(statisticsPage, { selectedDate: '2026-10-29', entries })
  const original = api.request
  api.request = async () => []
  try {
    await page.loadDayPosts('2026-10-29')
    assert.equal(page.data.dayPosts.length, 2)
    for (const post of page.data.dayPosts) {
      assert.equal(post.recordOnly, true)
      assert.equal(post.timeText, '')
      assert.deepEqual(post.thumbnailPaths, [])
      assert.deepEqual(post.image_urls, [])
    }
  } finally { api.request = original }
})
test('date statistics reuses month, plan and days, and invalidates an edited day or a changed session', async t => {
  const dates = ['2025-10-15', '2025-10-16']
  const paths = []
  const account = { sessionVersion: 1, globalData: { token: 'first' } }
  t.mock.method(global, 'getApp', () => account)
  t.mock.method(api, 'request', async path => {
    paths.push(path)
    if (path.startsWith('/me/checkins?month=')) return dates.map(date => ({ id: date, date, project_id: 'a' }))
    if (path.startsWith('/me/plan/projects')) return []
    const date = path.split('day=')[1]
    return [{ ...ownPost(date, date + 'T12:00:00Z'), content: account.globalData.token }]
  })
  const page = makePage(statisticsPage)
  const month = '/me/checkins?month=2025-10'
  const plan = '/me/plan/projects?include_expired=true&include_missed=true'
  const day = date => '/me/checkins/day?day=' + date
  await page.load(dates[0])
  assert.deepEqual(paths.splice(0), [month, plan, day(dates[0])])
  await page.selectDate(dates[1])
  assert.deepEqual(paths.splice(0), [day(dates[1])])
  await page.selectDate(dates[0])
  assert.deepEqual(paths, [])
  page.onMomentEdit({ detail: { id: dates[0] } })
  await page.onNoteSaved()
  assert.deepEqual(paths.splice(0), [day(dates[0])])
  await page.selectDate(dates[1])
  assert.deepEqual(paths, [])
  account.sessionVersion++
  account.globalData.token = 'second'
  await page.selectDate(dates[0])
  assert.deepEqual(paths, [month, plan, day(dates[0])])
  assert.equal(page.data.dayPosts[0].content, 'second')
  assert.equal(page.data.entries, undefined)
})

test('date statistics paints text first, loads visible thumbnails only and previews the tapped original', async t => {
  const date = '2025-10-15'
  const page = makePage(statisticsPage, { selectedDate: date, entries: [{ id: 'a', project_id: 'a', date }] })
  const paths = ['/images/files/1', '/images/files/2']
  t.mock.method(api, 'request', async () => [{ ...ownPost('a', date + 'T12:00:00Z'),
    user: { id: 'me', avatar_url: '/images/files/avatar' }, image_urls: paths }])
  const originals = [], thumbnails = []
  api.downloadImage = async url => { originals.push(url); return 'original' + url }
  api.downloadThumbnail = async url => { thumbnails.push(url); return 'thumbnail' + url }
  let imageCallback, preview
  global.wx = {
    createIntersectionObserver: () => ({
      relativeToViewport() {}, observe(selector, callback) { imageCallback = callback }, disconnect() {}
    }),
    previewImage(options) { preview = options }
  }
  try {
    await page.loadDayPosts(date)
    assert.equal(page.data.dayPosts[0].content, '今日记录')
    assert.equal(page.data.dayLoading, false)
    assert.deepEqual(page.data.dayPosts[0].thumbnailPaths, ['', ''])
    assert.deepEqual(thumbnails, [])
    imageCallback({ dataset: { index: 0 }, intersectionRatio: 1 })
    await new Promise(resolve => setImmediate(resolve))
    assert.deepEqual(thumbnails, paths)
    assert.deepEqual(page.data['dayPosts[0].thumbnailPaths'], paths.map(url => 'thumbnail' + url))
    assert.deepEqual(originals, [])
    await page.previewDayPhotos({ currentTarget: { dataset: { postId: 'a', photoIndex: 1 } } })
    assert.deepEqual(originals, paths)
    assert.deepEqual(preview, { current: 'original' + paths[1], urls: paths.map(url => 'original' + url) })
  } finally {
    delete global.wx
    delete api.downloadImage
    delete api.downloadThumbnail
  }
})

test('a late thumbnail or original cannot display on another statistics date', async t => {
  const dates = ['2025-10-15', '2025-10-16']
  const page = makePage(statisticsPage, { selectedDate: dates[0],
    entries: dates.map(date => ({ id: date, project_id: 'a', date })) })
  t.mock.method(api, 'request', async path => {
    const date = path.split('day=')[1]
    return [{ ...ownPost(date, date + 'T12:00:00Z'), image_urls: date === dates[0] ? ['photo'] : [] }]
  })
  let finishThumbnail, finishOriginal
  api.downloadThumbnail = () => new Promise(resolve => { finishThumbnail = resolve })
  api.downloadImage = () => new Promise(resolve => { finishOriginal = resolve })
  const preview = t.mock.fn()
  global.wx = { previewImage: preview }
  try {
    await page.loadDayPosts(dates[0])
    const opening = page.previewDayPhotos({ currentTarget: { dataset: { postId: dates[0], photoIndex: 0 } } })
    page.setData({ selectedDate: dates[1] })
    await page.loadDayPosts(dates[1])
    finishThumbnail('thumbnail-temp-path')
    finishOriginal('original-temp-path')
    await opening
    await new Promise(resolve => setImmediate(resolve))
    assert.equal(page.data.dayPosts[0].id, dates[1])
    assert.equal(page.data['dayPosts[0].thumbnailPaths'], undefined)
    assert.equal(preview.mock.callCount(), 0)
  } finally {
    delete global.wx
    delete api.downloadImage
    delete api.downloadThumbnail
  }
})
