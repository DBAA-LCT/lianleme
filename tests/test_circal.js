// 作者：DBAA-LCT｜时钟表盘回归测试
const assert = require('node:assert/strict')
const test = require('node:test')
const face = require('../miniprogram/pages/circal/face')
const api = require('../miniprogram/api/request')

let definition
const previousComponent = global.Component
global.Component = value => { definition = value }
require('../miniprogram/pages/circal/index')
global.Component = previousComponent

function page() {
  return {
    ...definition.methods, data: { ...definition.data },
    setData(values) { Object.assign(this.data, values) }
  }
}

test('the embedded dial uses today’s timeline instead of legacy local entries', t => {
  const date = '2026-12-11'
  t.mock.method(Date, 'now', () => Date.parse(date + 'T04:00:00Z'))
  const current = page()
  const today = { id: 'today', date, pending: true, start: 720 }
  current.planRows = [today, { ...today, id: 'old', date: '2026-12-10' }]
  current.onLoad()
  assert.deepEqual(current.data.rows, [today])
  assert.deepEqual(current.data.agendaRows, [today])
})

test('failed plan refresh preserves the existing dial and allows retry', async t => {
  const previous = global.getApp
  global.getApp = () => ({ sessionVersion: 1, getProfile: async () => { throw Error('offline') } })
  t.after(() => { global.getApp = previous })
  const current = page()
  current.onLoad()
  current.planRows = [{ id: 'saved', date: current.data.date, start: 480 }]
  current.refresh()
  await current.loadPlanDay()
  assert.equal(current.data.planError, true)
  assert.equal(current.data.planLoading, false)
  assert.equal(current.data.rows[0].id, 'saved')
})

test('the 24-hour face gives coincident events separate concentric lanes', () => {
  const paint = { addColorStop() {} }
  const canvas = new Proxy({
    createLinearGradient: () => paint,
    measureText: title => ({ width: title.length * 30 })
  }, { get: (context, key) => context[key] || (() => {}) })
  const items = [
    { id: 'a', title: '早会', kind: 'event', start: 360, end: 420, color: '#fff' },
    { id: 'b', title: '复盘', kind: 'event', start: 370, end: 400, color: '#fff' }
  ]
  const targets = face.drawDay(canvas, items, null)
  assert.equal(targets.length, 2)
  assert.ok(targets[0].radius > targets[1].radius)
  assert.equal(face.dialPoint(face.side / 2 + 293, face.side / 2).minute, 360)
})

function dialCanvas() {
  const paint = { addColorStop() {} }
  const state = { arcs: [], texts: [], lineWidth: 0 }
  const target = {
    createLinearGradient: () => paint,
    measureText: title => ({ width: title.length * 30 }),
    fillText: (...args) => state.texts.push(args)
  }
  const canvas = new Proxy(target, {
    get: (context, key) => context[key] || ((...args) => {
      if (key === 'arc') state.arcs.push(args)
      if (key === 'stroke') state.lineWidth = context.lineWidth
    }),
    set: (context, key, value) => { context[key] = value; return true }
  })
  return { canvas, state }
}

test('deadlines recolour the scale ticks on the dial and leave the lanes to time ranges', () => {
  const { canvas } = dialCanvas()
  const targets = face.drawDay(canvas, [
    { id: 'report', title: '交周报', start: 1080, end: null, color: '#ffb185', todo: true },
    { id: 'signup', title: '报名', start: 1080, end: 1080, color: '#8edebe', todo: true },
    { id: 'call', title: '回电', start: 1092, end: null, color: '#a7daff', todo: true },
    { id: 'meeting', title: '早会', start: 360, end: 420, color: '#fff' }
  ], null)
  const [report, signup, call] = ['report', 'signup', 'call'].map(id => targets.find(item => item.id === id))
  assert.ok([report, signup, call].every(item => item.tick), '截止时间是刻线而不是弧线')
  assert.deepEqual([report.minute, signup.minute, call.minute], [1080, 1080, 1092])
  // 同一时刻或相隔很近的截止并排错开，不会叠成一条。
  assert.deepEqual([report.offset, signup.offset, call.offset], [0, -12, 12])
  assert.equal(targets.find(item => item.id === 'meeting').radius, 293, '截止时间不再占用弧线车道')
  const current = page()
  current.targets = targets
  assert.equal(current.arcAt({ radius: 384, minute: 1080 }).id, 'report', '点在彩色刻度上选中该截止时间')
  assert.equal(current.arcAt({ radius: 384, minute: 1095 }).id, 'call', '并排的第二条彩色刻度各自可点')
  assert.equal(current.arcAt({ radius: 293, minute: 390 }).id, 'meeting')
  assert.equal(current.arcAt({ radius: 250, minute: 60 }), undefined, '没有彩色刻度的位置不会误选')
  assert.ok(face.tickDistance(report, 384, 1080) < face.tickDistance(report, 293, 1080), '刻度环内侧的弧线区域不会误选彩色刻度')
})

test('the dial only draws entries with a time and shows titles after selection', () => {
  const { canvas, state } = dialCanvas()
  const items = [
    { id: 'todo', title: '休息日', start: null, end: null, color: '#f39ab6' },
    { id: 'travel', title: '出差', start: null, end: null, color: '#8edebe' },
    { id: 'meeting', title: '早会', start: 360, end: 420, color: '#fff' }
  ]
  const targets = face.drawDay(canvas, items, null)
  assert.deepEqual(targets.map(item => item.id), ['meeting'])
  assert.ok(state.arcs.every(([, , radius]) => radius <= 421))
  const labels = state.texts.length
  face.drawReadout(canvas, '06:00')
  assert.deepEqual(state.texts.slice(labels).map(([title]) => title), ['06:00'])
  face.drawReadout(canvas, '06:00', { ...items[2], timeLabel: '06:00–07:00' })
  assert.deepEqual(state.texts.slice(-3).map(([title]) => title), ['06:00', '早会', '06:00–07:00'])
})

test('theme changes repaint the clock without moving timed entries or deadlines', () => {
  const items = [
    { id: 'lunch', start: 780, end: 840, color: '#fa4093' },
    { id: 'report', start: 1080, end: null, color: '#ffb185' }
  ]
  const { canvas } = dialCanvas()
  const targets = face.drawDay(canvas, items, 798, false)
  face.drawReadout(canvas, '13:18', null, false)
  const ink = canvas.fillStyle
  assert.deepEqual(face.drawDay(canvas, items, 798, true), targets)
  face.drawReadout(canvas, '13:18', null, true)
  assert.notEqual(canvas.fillStyle, ink)
})

test('completed all-day entries retain their color and open in the timeline', t => {
  const previous = global.wx
  const navigateTo = t.mock.fn()
  global.wx = { navigateTo }
  t.after(() => { global.wx = previous })
  const current = page()
  current.onLoad()
  current.planRows = [{ id: 'done', date: current.data.date, timelineId: 'read', timelineKind: 'scheduled',
    start: null, color: '#118855', resolved: true }]
  current.refresh()
  assert.equal(current.data.agendaRows[0].color, '#118855')
  current.openEntry({ currentTarget: { dataset: { id: 'done' } } })
  assert.match(navigateTo.mock.calls[0].arguments[0].url, /focusId=read/)
})

test('timeline items stay available for planning and the selected arc opens in place', async t => {
  const date = '2026-12-11'
  t.mock.method(Date, 'now', () => Date.parse(date + 'T04:00:00Z'))
  let lunchTime = { start_time: '13:00', end_time: '14:00' }
  t.mock.method(api, 'request', async (path, method, body) => {
    if (path === '/me/plan/projects/lunch/schedule/time') {
      assert.equal(method, 'PATCH')
      assert.deepEqual(body, { start_time: '13:00', end_time: '14:30' })
      lunchTime = body
      return {}
    }
    if (path === `/me/plan/events?start=${date}&end=${date}`) {
      return [{ id: 'personal', date, title: '开会', start: '12:15', end: '13:00', color: '#8b5cf6' }]
    }
    if (path === '/me/plan/projects?include_expired=true') return [
      { id: 'lunch', title: '午饭', schedule: { mode: 'daily', ...lunchTime } }
    ]
    if (path === '/me/checkins?month=2026-12') return []
    assert.fail(path)
  })
  const previousWx = global.wx
  const previousApp = global.getApp
  const routes = []
  const app = { getProfile: async () => ({ id: 'circal-user' }), sessionVersion: 1 }
  global.getApp = () => app
  global.wx = { getStorageSync: () => null, navigateTo: ({ url }) => routes.push(url) }
  t.after(() => { global.wx = previousWx; global.getApp = previousApp })
  const current = page()
  current.onLoad()
  current.visible = true
  await current.loadPlanDay()
  assert.deepEqual(current.data.rows.map(item => [item.title, item.timeLabel]), [
    ['开会', '12:15–13:00'], ['午饭', '13:00–14:00']
  ])
  assert.equal(current.data.planError, false)
  assert.deepEqual(current.data.agendaRows.map(item => item.title), ['午饭'])
  t.mock.method(current, 'redraw', () => {})
  // 表盘位置独立于列表滚动，触点直接按屏幕坐标换算。
  const touch = (x, y) => ({ clientX: x, clientY: y + 300 })
  current.canvas = { left: 0, top: 300, width: face.side, height: face.side }
  current.targets = [{ id: 'timeline-scheduled-lunch', radius: 293, start: 780, end: 840 }]
  const direction = 810 / 1440 * Math.PI * 2 - Math.PI / 2
  const arcPoint = touch(face.side / 2 + 315 * Math.cos(direction), face.side / 2 + 315 * Math.sin(direction))
  current.startFace({ touches: [arcPoint] })
  current.endFace({ changedTouches: [arcPoint] })
  assert.equal(current.data.readoutId, 'timeline-scheduled-lunch')
  assert.equal(current.data.planDraft, null)
  assert.deepEqual(routes, [])
  const center = touch(face.side / 2, face.side / 2)
  current.startFace({ touches: [center] })
  current.endFace({ changedTouches: [center] })
  assert.equal(current.data.readoutId, '')
  // 选中后点表盘空白处、或点页面其它空白处，都会取消选中
  current.startFace({ touches: [arcPoint] })
  current.endFace({ changedTouches: [arcPoint] })
  assert.equal(current.data.readoutId, 'timeline-scheduled-lunch')
  const bare = touch(face.side / 2 + 120, face.side / 2 + 120)
  current.startFace({ touches: [bare] })
  current.endFace({ changedTouches: [bare] })
  assert.equal(current.data.readoutId, '', '点表盘空白处取消选中')
  current.startFace({ touches: [arcPoint] })
  current.endFace({ changedTouches: [arcPoint] })
  assert.equal(current.data.readoutId, 'timeline-scheduled-lunch')
  current.clearReadout()
  assert.equal(current.data.readoutId, '', '点下方列表取消选中')
  current.startFace({ touches: [arcPoint] })
  current.openHeldArc(current.gesture)
  // 长按打卡项就地弹出规划弹窗，不再跳转时间轴
  assert.equal(current.data.planDraft.title, '午饭')
  assert.equal(current.data.planDraft.status, '待打卡')
  assert.equal(current.data.planDraft.repeatLabel, '每天')
  assert.deepEqual(routes, [])
  current.setData({ planDraft: { ...current.data.planDraft, endTime: '14:30' } })
  await current.savePlanDraft()
  assert.equal(current.data.rows.find(item => item.title === '午饭').timeLabel, '13:00–14:30')
  // 弹窗里的「更多规划设置」仍然进入时间轴的完整设置
  current.openPlanDraft(current.data.rows.find(item => item.title === '午饭'))
  current.openFullPlan()
  assert.equal(routes.length, 1)
  assert.match(routes[0], /focusId=lunch/)
  assert.match(routes[0], /focusKind=scheduled/)
  assert.match(routes[0], /\/pages\/calendar-timeline\/timeline\?date=/)
  const blank = touch(face.side / 2 + 293, face.side / 2)
  const blankEnd = touch(face.side / 2, face.side / 2 + 293)
  current.startFace({ touches: [blank] })
  current.moveFace({ touches: [blankEnd] })
  current.endFace({ changedTouches: [blankEnd] })
  assert.equal(current.data.planDraft, null)
})

test('a request started before midnight cannot overwrite the new Circal day', async t => {
  const date = '2026-12-11'
  const next = '2026-12-12'
  let now = Date.parse(date + 'T15:00:00Z')
  t.mock.method(Date, 'now', () => now)
  let release
  let started
  const requesting = new Promise(resolve => { started = resolve })
  t.mock.method(api, 'request', async path => {
    if (path.includes(`start=${date}`)) {
      started()
      return new Promise(resolve => { release = resolve })
    }
    if (path.includes(`start=${next}`)) return [{ id: 'next', date: next, title: '第二天', start: '10:00', end: '11:00' }]
    return []
  })
  const previousWx = global.wx
  const previousApp = global.getApp
  const app = { getProfile: async () => ({ id: 'circal-user' }), sessionVersion: 1 }
  global.getApp = () => app
  global.wx = { getStorageSync: () => null }
  t.after(() => { global.wx = previousWx; global.getApp = previousApp })
  const current = page()
  current.onLoad()
  current.visible = true
  const previous = current.loadPlanDay()
  await requesting
  // 过了零点，表盘跟着时钟换到新的一天并重新读取；旧一天的请求晚到也不会盖掉新的一天。
  now = Date.parse(next + 'T01:00:00Z')
  current.refresh()
  const later = current.loadPlanDay()
  release([{ id: 'old', date, title: '旧日期', start: '10:00', end: '11:00' }])
  await Promise.all([previous, later])
  assert.equal(current.data.date, next)
  assert.deepEqual([current.data.day, current.data.month], [12, '12月'])
  assert.deepEqual(current.data.rows.map(item => item.title), ['第二天'])
})

test('planned tasks stay available before and after their time until completed', () => {
  const current = page()
  const date = '2026-12-11'
  const task = { id: 'reading', date, start: 600, end: 660, pending: true }
  current.planRows = [task]
  for (const hour of ['01', '02', '04']) {
    current.refresh(Date.parse(date + 'T' + hour + ':30:00Z'))
    assert.deepEqual(current.data.agendaRows, [task])
  }
  current.planRows = [{ ...task, pending: false, resolved: true }]
  current.refresh(Date.parse(date + 'T04:31:00Z'))
  assert.deepEqual(current.data.agendaRows, [])
  assert.equal(current.data.rows[0].resolved, true)
})

test('creation is delegated to the agenda only when ready', () => {
  const current = page()
  const events = []
  current.triggerEvent = name => events.push(name)
  current.chooseNewEntry()
  assert.deepEqual(events, [])
  current.setData({ canCreateProject: true })
  current.chooseNewEntry()
  assert.deepEqual(events, ['newproject'])
})

test('the Circal title tools open the timeline for today and subscribe reminders once the plan has loaded', async t => {
  const date = '2026-12-11'
  t.mock.method(Date, 'now', () => Date.parse(date + 'T05:30:00Z'))
  const routes = []
  const toasts = []
  const requests = []
  t.mock.method(api, 'request', async path => {
    requests.push(path)
    if (path.startsWith('/me/plan/deadline-reminders')) return { enabled: false }
    return []
  })
  const previousWx = global.wx
  const previousApp = global.getApp
  global.wx = { getStorageSync: () => null, navigateTo: ({ url }) => routes.push(url), showToast: ({ title }) => toasts.push(title) }
  global.getApp = () => ({ getProfile: async () => ({ id: 'circal-user' }), sessionVersion: 1 })
  t.after(() => { global.wx = previousWx; global.getApp = previousApp })
  const current = page()
  current.onLoad()
  assert.equal(current.data.readyForProjects, false, '时间轴数据读取完成前不能订阅提醒')
  const tap = { currentTarget: { dataset: { date } } }
  await current.subscribePlanDeadlineReminders(tap)
  assert.deepEqual(requests, [])
  current.visible = true
  await current.loadPlanDay()
  assert.equal(current.data.readyForProjects, true)
  current.openTimeline()
  assert.deepEqual(routes, ['/pages/calendar-timeline/timeline?date=2026-12-11'])
  await current.subscribePlanDeadlineReminders(tap)
  assert.equal(requests.at(-1), '/me/plan/deadline-reminders?date=2026-12-11')
  assert.deepEqual(toasts, ['日程消息订阅暂不可用'])
  assert.equal(current.data.subscribingPlan, false)
})

test('checked-in or skipped plan items leave the live list, and goal actions reach the agenda', async t => {
  const date = '2026-12-11'
  t.mock.method(Date, 'now', () => Date.parse(date + 'T05:30:00Z'))
  let checkinsAvailable = true
  t.mock.method(api, 'request', async path => {
    if (path === '/me/plan/projects?include_expired=true') return [
      { id: 'lunch', title: '吃', schedule: { mode: 'daily', start_time: '13:00', end_time: '14:00' } },
      { id: 'read', title: '学' },
      { id: 'run', title: '练', schedule: { mode: 'daily', deadline: '12:00' } },
      { id: 'walk', title: '走', schedule: { mode: 'daily', start_time: '15:00', end_time: '16:00' } }
    ]
    if (path === '/me/plan/events?start=' + date + '&end=' + date) return []
    if (path === '/me/checkins?month=2026-12') {
      if (!checkinsAvailable) throw new Error('offline')
      return [
        { date, project_id: 'lunch', skipped: false, duration_seconds: 600 },
        { date, project_id: 'read', skipped: true }
      ]
    }
    assert.fail(path)
  })
  const previousWx = global.wx
  const previousApp = global.getApp
  const tabs = []
  const app = { getProfile: async () => ({ id: 'circal-user' }), sessionVersion: 1, globalData: {} }
  global.getApp = () => app
  global.wx = { getStorageSync: () => null, switchTab: ({ url }) => tabs.push(url) }
  t.after(() => { global.wx = previousWx; global.getApp = previousApp })
  const current = page()
  current.onLoad()
  current.visible = true
  await current.loadPlanDay()
  // 13:30：吃已打卡、学当天已跳过、练已过截止时间、走还没开始。
  assert.deepEqual(current.data.agendaRows.filter(item => item.pending).map(item => [item.title, item.timeLabel]), [['练', '12:00 截止'], ['走', '15:00–16:00']])
  assert.equal(current.data.planError, false)
  assert.equal(current.data.rows.find(item => item.title === '吃').status, '已打卡')
  assert.equal(current.data.rows.find(item => item.title === '学').status, '已跳过')
  assert.equal(current.data.rows.find(item => item.title === '吃').checkinState, 'checkedIn')
  const skipped = current.data.rows.find(item => item.title === '学')
  assert.deepEqual([skipped.checkinState, skipped.timeMode, skipped.timeLabel, skipped.resolved],
    ['skipped', 'unassigned', '未安排', true])
  current.openEntry({ currentTarget: { dataset: { id: current.data.agendaRows[0].id } } })
  assert.equal(app.globalData.planCheckinProjectId, 'run', '实时打卡项去今日页打卡，定位到这个打卡项')
  assert.deepEqual(tabs, ['/pages/spider-track-preview/index'])
  current.openEntry({ currentTarget: { dataset: { id: current.data.agendaRows[1].id } } })
  assert.equal(app.globalData.planCheckinProjectId, 'walk')
  assert.equal(tabs.at(-1), '/pages/spider-track-preview/index')
  current.openPlanDraft(current.data.agendaRows[0])
  assert.equal(current.data.planDraft.status, '待打卡')
  assert.equal(current.data.planDraft.title, '练')
  const events = []
  current.triggerEvent = (...event) => events.push(event)
  current.openGoals({ currentTarget: { dataset: { id: 'goal-read' } } })
  current.loadGoals()
  current.openPreview()
  assert.deepEqual(events, [['opengoal', { id: 'goal-read' }], ['retrygoals'], ['openpreview']])
  checkinsAvailable = false
  await current.loadPlanDay()
  assert.equal(current.data.planError, true, '打卡记录读不到时提示重试')
  assert.equal(current.data.rows.find(item => item.title === '吃').status, '打卡状态暂不可用')
  assert.equal(current.data.agendaRows.some(item => item.pending), false)
})

test('a zero-height stage is retried instead of cached into a blank face', async t => {
  const date = '2026-12-11'
  t.mock.method(Date, 'now', () => Date.parse(date + 'T05:15:00Z'))
  const previousWx = global.wx
  global.wx = { getStorageSync: () => null, getWindowInfo: () => ({ pixelRatio: 2 }) }
  t.after(() => { global.wx = previousWx })
  const current = page()
  current.onLoad()
  t.mock.method(current, 'redraw', () => {})
  const node = { getContext: () => ({}) }
  let calls = 0
  current.createSelectorQuery = () => ({
    select: () => ({ fields: () => ({ select: () => ({ fields: () => ({ exec: callback => {
      calls++
      callback([{ node }, calls === 1
        ? { width: 300, height: 0, left: 0, top: 0 }
        : { width: 300, height: 300, left: 0, top: 40 }])
    } }) }) }) })
  })
  current.setupCanvas()
  assert.equal(current.canvas, undefined, '零高度时不能缓存画布')
  assert.equal(current.data.canvasError, false, '布局未算完不算加载失败')
  await new Promise(resolve => setTimeout(resolve, 120))
  assert.equal(calls, 2)
  assert.equal(current.canvas.pixelWidth, 600)
  assert.equal(current.canvas.pixelHeight, 600)
  assert.equal(node.height, 600)
  assert.equal(current.data.canvasError, false)
})

test('the face keeps its canvas and snapshot while a sheet is open and is remeasured on show', t => {
  const date = '2026-12-11'
  t.mock.method(Date, 'now', () => Date.parse(date + 'T05:15:00Z'))
  const previousWx = global.wx
  global.wx = { getStorageSync: () => null }
  t.after(() => { global.wx = previousWx })
  const current = page()
  current.onLoad()
  t.mock.method(current, 'redraw', () => {})
  const canvas = current.canvas = { node: {}, ctx: null, width: 300, height: 300, pixelWidth: 600, pixelHeight: 600, left: 0, top: 160 }
  current.setData({ faceSnapshot: 'wxfile://face.png' })
  current.openPlanDraft({ title: '读书', date })
  assert.equal(current.canvas, canvas, '打开弹窗不销毁画布')
  assert.equal(current.data.faceSnapshot, 'wxfile://face.png', '弹窗遮罩下面仍是表盘截图')
  current.closePlanDraft()
  assert.equal(current.data.faceSnapshot, 'wxfile://face.png')
  let queried = 0
  current.createSelectorQuery = () => ({ select: () => ({ fields: () => ({ select: () => ({ fields: () => ({ exec: () => { queried++ } }) }) }) }) })
  t.mock.method(current, 'loadPlanDay', async () => {})
  current.visible = true
  current.onShow()
  assert.equal(queried, 1, '回到页面时重新测量')
  current.onHide()
})

test('each redraw publishes a canvas snapshot for the visible dial', t => {
  const date = '2026-12-11'
  t.mock.method(Date, 'now', () => Date.parse(date + 'T05:15:00Z'))
  const previousWx = global.wx
  const captures = []
  const removed = []
  global.wx = {
    getStorageSync: () => null,
    canvasToTempFilePath: options => { captures.push(options) },
    getFileSystemManager: () => ({ unlink: ({ filePath }) => removed.push(filePath) })
  }
  t.after(() => { global.wx = previousWx })
  const current = page()
  current.onLoad()
  const node = {}
  current.canvas = { node, ctx: null, width: 300, height: 300 }
  current.publishFace()
  current.publishFace()
  assert.equal(captures.length, 1, '上一张截图还没出来时不重复截图')
  captures[0].success({ tempFilePath: 'wxfile://face-1.png' })
  assert.equal(current.data.faceSnapshot, '', '重画期间拍到的旧帧不显示')
  assert.equal(captures.length, 2, '旧帧出来后补拍最新的一帧')
  captures[1].success({ tempFilePath: 'wxfile://face-2.png' })
  assert.equal(current.data.faceSnapshot, 'wxfile://face-2.png')
  current.publishFace()
  captures[2].success({ tempFilePath: 'wxfile://face-3.png' })
  current.publishFace()
  captures[3].fail({})
  assert.equal(current.data.faceSnapshot, 'wxfile://face-3.png', '截图失败时保留上一张')
  assert.deepEqual(removed, ['wxfile://face-1.png'], '没来得及显示的旧帧直接删掉')
  current.publishFace()
  captures[4].success({ tempFilePath: 'wxfile://face-4.png' })
  assert.deepEqual(removed, ['wxfile://face-1.png', 'wxfile://face-2.png'], '过期的那张和更早的临时图都会删掉')
  current.openPlanDraft({ id: 'a', title: '冥想', date, start: null, end: null, kind: 'task', timelineId: 'p' })
  assert.equal(current.data.planDraft.title, '冥想', '弹窗直接打开，不再等截图')
  current.closePlanDraft()
  assert.equal(current.data.faceSnapshot, 'wxfile://face-4.png')
})
