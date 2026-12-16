// 作者：DBAA-LCT｜导航栏回归测试
const assert = require('node:assert/strict')
const test = require('node:test')
const fs = require('node:fs')
const path = require('node:path')
const { TAB_ITEMS, TAB_BY_INDEX, readTabLayout, saveTabLayout, visibleTabs, moveTab } = require('../miniprogram/utils/tab-layout')
const { takeStatisticsEntry } = require('../miniprogram/utils/statistics-preference')
const { syncPageTab } = require('../miniprogram/utils/tab-gestures')

const root = path.join(__dirname, '..', 'miniprogram')
const app = JSON.parse(fs.readFileSync(path.join(root, 'app.json'), 'utf8'))
let tabDefinition
global.Component = component => { tabDefinition = component }
require('../miniprogram/custom-tab-bar/index.js')

function barInstance(data = {}) {
  return { ...tabDefinition.methods, data: { ...tabDefinition.data, ...data }, patches: [],
    setData(patch, callback) { this.patches.push(patch); Object.assign(this.data, patch); if (callback) callback() },
    measureTabs() {} }
}

function touch(x, timeStamp, end = false) {
  return { timeStamp, touches: end ? [] : [{ identifier: 1, clientX: x, clientY: 600 }],
    changedTouches: [{ identifier: 1, clientX: x, clientY: 600 }] }
}

test('Circal is embedded in the agenda tab', () => {
  assert.equal(app.tabBar.custom, true)
  assert.deepEqual(app.tabBar.list.map(item => item.pagePath), [
    'pages/spider-track-preview/index', 'pages/calendar-timeline/index', 'pages/calendar/calendar', 'pages/profile/profile'
  ])
  assert.equal(app.pages[0], app.tabBar.list[0].pagePath)
  // tabIndex 才是原生页签槽位；菜单顺序里夹着的“待办统计”和日期统计共用一个页面。
  assert.equal(TAB_BY_INDEX.length, app.tabBar.list.length)
  assert.deepEqual(TAB_BY_INDEX.map(item => item.pagePath), app.tabBar.list.map(item => `/${item.pagePath}`))
  assert.equal(TAB_ITEMS.some(item => item.navigateTo), false)
  assert.ok(!app.pages.includes('pages/circal/index'))
  const agenda = JSON.parse(fs.readFileSync(path.join(root, 'pages/calendar-timeline/index.json'), 'utf8'))
  assert.equal(agenda.usingComponents.circal, '../circal/index')
  const schedule = fs.readFileSync(path.join(root, 'pages/calendar-timeline/schedule.wxml'), 'utf8')
  assert.match(schedule, /wx:if="\{\{agendaMode === 'today'\}\}" class="calendar-circal"[^>]*>\s*<circal /)
  assert.match(schedule, /<circal [^>]*bind:openpreview="openAgendaPreview"[^>]*bind:newproject="newAgendaProject"/)
  assert.deepEqual(tabDefinition.data.list.map(item => item.text), ['今日', '日程', '统计', '我的'])
  assert.deepEqual(tabDefinition.data.menuList.map(item => item.text), ['今日', '日程', '日期统计', '待办统计', '我的'])
  const component = fs.readFileSync(path.join(root, 'custom-tab-bar/index.wxml'), 'utf8')
  assert.match(component, /<morph-icon/)
  for (const item of app.tabBar.list) {
    assert.ok(fs.existsSync(path.join(root, item.iconPath)))
    assert.ok(fs.existsSync(path.join(root, item.selectedIconPath)))
  }
})

test('the expanded dock menu uses the visible tab order and switches to the selected tab', t => {
  const original = global.wx
  t.after(() => { global.wx = original })
  const urls = []
  const stored = new Map([['display:reduce-motion', true]])
  global.wx = {
    getStorageSync: key => stored.get(key),
    setStorageSync: (key, value) => stored.set(key, value),
    switchTab({ url, success }) { urls.push(url); success() }
  }
  saveTabLayout(moveTab(readTabLayout(), 'profile', -1))
  const bar = barInstance()
  bar.syncSelected(0)
  const choose = index => bar.chooseMenuTab({ currentTarget: { dataset: { index } } })
  assert.deepEqual(bar.data.list.map(item => item.text), ['今日', '日程', '统计', '我的'])
  assert.deepEqual(bar.data.menuList.map(item => item.text), ['今日', '日程', '日期统计', '待办统计', '我的'])
  choose(1)
  assert.deepEqual(urls, [])
  bar.toggleMenu()
  choose(6)
  assert.equal(bar.data.menuOpen, true)
  assert.equal(bar.data.reduceMotion, true)
  choose(0)
  assert.equal(bar.data.menuOpen, false)
  assert.deepEqual(urls, [])
  for (const index of [2, 3, 4]) {
    bar.toggleMenu()
    choose(index)
    assert.equal(bar.data.menuOpen, false)
    if (index === 2) assert.equal(takeStatisticsEntry(), 'date')
    // 待办统计与日期统计共用同一个原生页签，靠入口标记切换页内视图
    if (index === 3) assert.equal(takeStatisticsEntry(), 'project')
  }
  assert.deepEqual(urls, [
    '/pages/calendar/calendar',
    '/pages/calendar/calendar',
    '/pages/profile/profile'
  ])
  bar.selectTab(2)
  assert.equal(takeStatisticsEntry(), 'combined')
})

test('a legacy Circal dock shortcut migrates to the agenda tab', t => {
  const previousWx = global.wx
  t.after(() => { global.wx = previousWx })
  const stored = new Map([['display:tab-layout', {
    order: ['today', 'agenda', 'statistics', 'profile', 'circal'],
    dockIds: ['today', 'circal', 'statistics', 'profile']
  }]])
  const urls = []
  global.wx = {
    getStorageSync: key => stored.get(key),
    setStorageSync: (key, value) => stored.set(key, value),
    switchTab({ url, success }) { urls.push(url); success() }
  }
  const bar = barInstance()
  bar.syncSelected(0)
  const agendaIndex = bar.data.list.findIndex(item => item.id === 'agenda')
  assert.notEqual(agendaIndex, -1)
  bar.switchTab({ currentTarget: { dataset: { index: agendaIndex } } })
  assert.deepEqual(urls, ['/pages/calendar-timeline/index'])
  assert.equal(bar.data.list.some(item => item.id === 'circal'), false)
  assert.equal(bar.data.menuList.some(item => item.id === 'circal'), false)
})

test('reordered split tabs switch by route after a cached dock refreshes its layout', t => {
  const stored = new Map()
  const urls = []
  const previousWx = global.wx
  t.after(() => { global.wx = previousWx })
  global.wx = {
    getStorageSync: key => stored.get(key),
    setStorageSync: (key, value) => stored.set(key, value),
    switchTab({ url, success }) { urls.push(url); success() }
  }
  const bar = barInstance()
  bar.syncSelected(3)
  assert.equal(bar.data.selected, 3)
  stored.set('display:tab-layout', { agenda: false, order: ['today', 'profile', 'agenda', 'statistics', 'projectStatistics'] })
  bar.syncSelected(3)
  assert.deepEqual(bar.data.list.map(item => item.text), ['今日', '我的', '日程', '统计'])
  assert.equal(bar.data.selected, 1)
  bar.toggleMenu()
  bar.chooseMenuTab({ currentTarget: { dataset: { index: 4 } } })
  assert.deepEqual(urls, ['/pages/calendar/calendar'])
  assert.equal(takeStatisticsEntry(), 'project')
  bar.syncSelected(2, { statsMode: 'project' })
  assert.equal(bar.data.selected, 3)
  assert.equal(bar.data.menuSelected, 4)
  bar.syncSelected(1)
  assert.equal(bar.data.selected, 2)
  assert.equal(bar.data.selectionReady, true)
  saveTabLayout(moveTab(readTabLayout(), 'profile', 3))
  bar.syncSelected(1)
  assert.deepEqual(bar.data.list.map(item => item.text), ['今日', '日程', '统计', '我的'])
  assert.equal(bar.data.selected, 1)
})

test('both previews select tabs locally and keep the selection when reordered', () => {
  const bar = barInstance()
  const list = visibleTabs(moveTab(readTabLayout(), 'today', 2))
  bar.data.previewTabs = list
  tabDefinition.properties.previewTabs.observer.call(bar, list)
  assert.equal(bar.data.list.length, 4)
  assert.equal(bar.data.menuList.length, 5)
  assert.equal(bar.data.selected, 2)
  assert.equal(bar.data.list[2].id, 'today')
  bar.switchTab({ currentTarget: { dataset: { index: 0 } } })
  assert.equal(bar.data.selected, 0)
  assert.equal(bar.data.dragIndex, 0)
  bar.chooseMenuTab({ currentTarget: { dataset: { index: bar.data.menuList.findIndex(tab => tab.id === 'projectStatistics') } } })
  assert.equal(bar.data.menuList[bar.data.menuSelected].id, 'projectStatistics')
  assert.equal(bar.data.list[bar.data.selected].id, 'statistics')
  bar.chooseMenuTab({ currentTarget: { dataset: { index: 4 } } })
  const picked = list[4].pagePath
  assert.equal(bar.data.selected, 3)
  assert.equal(bar.data.dragIndex, 3)
  const reordered = [list[4], ...list.slice(0, 4), ...list.slice(5)]
  bar.data.previewTabs = reordered
  tabDefinition.properties.previewTabs.observer.call(bar, reordered)
  assert.equal(bar.data.list[bar.data.selected].pagePath, picked)
  assert.equal(bar.data.dragIndex, 0)
  assert.equal(bar.switching, undefined)
})

test('page sync always paints that page index without animation', () => {
  const bar = barInstance()
  bar.syncSelected(2)
  assert.equal(bar.data.selected, 2)
  assert.equal(bar.data.dragIndex, 2)
  assert.equal(bar.data.selectionReady, true)
  assert.equal(bar.data.animateSelection, false)
})

test('swiping up opens the menu only in the arrow mode without switching tabs', () => {
  for (const expandMode of ['button', 'swipe']) {
    const bar = barInstance({ expandMode, selectionReady: true, selected: 0, dragIndex: 0 })
    bar.onTabTouchStart(touch(60, 0))
    const event = touch(60, 100)
    event.touches[0].clientY = 550
    event.changedTouches[0].clientY = 550
    bar.onTabTouchMove(event)
    assert.equal(bar.data.menuOpen, expandMode === 'swipe')
    assert.equal(bar.switching, undefined)
  }
})

test('the arrow hides three seconds after the latest interaction and pauses while held', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const bar = barInstance({ expandMode: 'swipe' })
  assert.equal(bar.data.arrowVisible, false)
  bar.scheduleArrowHide()
  t.mock.timers.tick(2999)
  assert.equal(bar.data.arrowVisible, true)
  bar.showArrow()
  t.mock.timers.tick(5000)
  assert.equal(bar.data.arrowVisible, true)
  bar.scheduleArrowHide()
  t.mock.timers.tick(3000)
  assert.equal(bar.data.arrowVisible, false)
})

test('the destination dock shows the arrow for three seconds after tab arrival', t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] })
  const previousWx = global.wx
  t.after(() => { global.wx = previousWx })
  let arrive
  global.wx = {
    getStorageSync: key => key === 'display:tab-layout' ? { expandMode: 'swipe' } : undefined,
    switchTab: options => { arrive = options.success }
  }
  const source = barInstance()
  const destination = barInstance()
  source.syncSelected(0)
  source.switchTab({ currentTarget: { dataset: { index: 1 } } })
  t.mock.timers.tick(500)
  destination.syncSelected(1)
  arrive()
  assert.equal(destination.data.arrowVisible, true)
  t.mock.timers.tick(2500)
  destination.syncSelected(1)
  assert.equal(destination.data.arrowVisible, true)
  t.mock.timers.tick(499)
  assert.equal(destination.data.arrowVisible, true)
  t.mock.timers.tick(1)
  assert.equal(destination.data.arrowVisible, false)
  tabDefinition.lifetimes.detached.call(source)
  tabDefinition.lifetimes.detached.call(destination)
})

test('page sync repairs a cached dock left on another tab', () => {
  const bar = barInstance({ selected: 1, dragIndex: 1, dragSelected: 1, selectionReady: true, animateSelection: true })
  bar.syncSelected(0)
  assert.equal(bar.data.selected, 0)
  assert.equal(bar.data.dragIndex, 0)
  assert.equal(bar.data.dragSelected, 0)
  assert.equal(bar.data.animateSelection, false)
})

test('tap switches immediately without writing the destination into the source dock', () => {
  const bar = barInstance()
  const routes = [], pulses = []
  bar.syncSelected(0)
  global.wx = { vibrateShort: options => pulses.push(options.type), switchTab: options => routes.push(options.url) }
  try {
    bar.switchTab({ currentTarget: { dataset: { index: 1 } } })
    assert.deepEqual(routes, ['/pages/calendar-timeline/index'])
    assert.deepEqual(pulses, ['light'])
    assert.equal(bar.data.selected, 0)
    assert.equal(bar.data.dragIndex, 0)
    assert.equal(bar.switching, true)
    bar.switchTab({ currentTarget: { dataset: { index: 2 } } })
    assert.equal(routes.length, 1)
    assert.equal(pulses.length, 1)
  } finally { delete global.wx }
})

test('destination page corrects its own cached dock independently', () => {
  const source = barInstance(), destination = barInstance({ selected: 2, dragIndex: 2, selectionReady: true })
  source.syncSelected(0)
  global.wx = { vibrateShort() {}, switchTab(options) {
    options.success && options.success()
    destination.syncSelected(1)
  } }
  try {
    source.selectTab(1)
    assert.equal(source.data.selected, 0)
    assert.equal(source.switching, false)
    assert.equal(destination.data.selected, 1)
    assert.equal(destination.data.dragIndex, 1)
    assert.equal(destination.data.animateSelection, false)
    assert.equal(destination.data.highlightFrom, 0)
    destination.syncSelected(1)
    assert.equal(destination.data.highlightFrom, 0)
    destination.finishHighlight()
    assert.equal(destination.data.highlightFrom, -1)
  } finally { delete global.wx }
})

test('re-entering a page releases the lock left by its previous switch', () => {
  // The custom tabBar never receives pageLifetimes, so Page.onShow -> syncSelected
  // is the only moment that can unlock a dock whose switch already succeeded.
  const cached = barInstance()
  cached.syncSelected(2)
  global.wx = { vibrateShort() {}, switchTab() {} }
  try {
    cached.selectTab(1)
    assert.equal(cached.switching, true)
    cached.selectTab(0)
    assert.equal(cached.switching, true)
    cached.syncSelected(2)
    assert.equal(cached.switching, false)
    assert.equal(cached.data.selectionReady, true)
    assert.equal(cached.data.selected, 2)
    assert.equal(cached.data.dragIndex, 2)
  } finally { delete global.wx; cached.releaseSwitch() }
})

test('tapping around all four tabs keeps switching', () => {
  const pages = tabDefinition.data.list.map(() => barInstance())
  pages.forEach((page, index) => page.syncSelected(index))
  let current = 0
  global.wx = { vibrateShort() {}, switchTab(options) {
    const target = pages[0].data.list.findIndex(item => item.pagePath === options.url)
    options.success && options.success()
    current = target
    pages[current].syncSelected(current)
  } }
  try {
    for (const target of [1, 0, 2, 3, 0, 1, 2, 3, 0]) {
      pages[current].selectTab(target)
      assert.equal(current, target)
    }
  } finally { delete global.wx }
})

test('a stalled navigation releases the lock on the fallback timer', async () => {
  const bar = barInstance()
  bar.syncSelected(1)
  global.wx = { vibrateShort() {}, switchTab() {} }
  try {
    bar.selectTab(2)
    assert.equal(bar.switching, true)
    await new Promise(resolve => setTimeout(resolve, 1400))
    assert.equal(bar.switching, false)
  } finally { delete global.wx; if (bar.switchTimer) clearTimeout(bar.switchTimer) }
})

test('failed navigation restores a dragged dock to the source tab', () => {
  const bar = barInstance()
  bar.syncSelected(1)
  bar.setData({ dragging: true, dragIndex: 2, dragSelected: 2 })
  global.wx = { vibrateShort() {}, switchTab(options) { options.fail() } }
  try {
    bar.selectTab(2)
    assert.equal(bar.switching, false)
    assert.equal(bar.data.selected, 1)
    assert.equal(bar.data.dragging, false)
    assert.equal(bar.data.dragIndex, 1)
    assert.equal(bar.data.dragSelected, 1)
  } finally { delete global.wx }
})

test('drag follows the finger and switches immediately on release', () => {
  const bar = barInstance({ selectionReady: true, selected: 0, dragIndex: 0, dragSelected: 0 })
  const routes = []
  bar.tabRects = [0, 1, 2, 3].map(index => ({ left: 20 + index * 80, width: 80 }))
  global.wx = { vibrateShort() {}, switchTab(options) { routes.push(options.url) } }
  try {
    bar.onTabTouchStart(touch(60, 0))
    bar.onTabTouchMove(touch(160, 100))
    assert.equal(bar.data.dragging, true)
    assert.equal(bar.data.dragIndex, 1.25)
    bar.onTabTouchEnd(touch(300, 180, true))
    assert.deepEqual(routes, ['/pages/profile/profile'])
    assert.equal(bar.data.selected, 0)
    assert.equal(bar.data.dragging, true)
    assert.equal(bar.data.dragIndex, 3)
  } finally { delete global.wx }
})

test('drag cancellation returns the preview to the current page', () => {
  const bar = barInstance({ selectionReady: true, selected: 1, dragIndex: 1.7, dragSelected: 2, dragging: true })
  bar.onTabTouchCancel()
  assert.equal(bar.data.dragging, false)
  assert.equal(bar.data.dragIndex, 1)
  assert.equal(bar.data.dragSelected, 1)
})

test('an unbound dock stays hidden until its page supplies an index', () => {
  const bar = barInstance()
  assert.equal(bar.data.selected, -1)
  assert.equal(bar.data.selectionReady, false)
  bar.syncSelected(1)
  assert.equal(bar.data.selected, 1)
  assert.equal(bar.data.selectionReady, true)
})

test('late callbacks on one page instance cannot alter another page dock', () => {
  const source = barInstance(), destination = barInstance()
  source.syncSelected(0)
  destination.syncSelected(2)
  source.syncSelected(0)
  assert.equal(source.data.selected, 0)
  assert.equal(destination.data.selected, 2)
})

test('selection and drawer visibility are painted together and ready cannot reveal a covered dock', () => {
  const page = { route: 'pages/spider-track-preview/index', data: { modalOpen: true } }
  const previous = global.getCurrentPages
  global.getCurrentPages = () => [page]
  try {
    const bar = barInstance()
    bar.syncSelected(0)
    assert.equal(bar.data.hidden, true)
    assert.equal(bar.patches[0].selectionReady, true)
    assert.equal(bar.patches[0].hidden, true)
    tabDefinition.lifetimes.ready.call(bar)
    assert.equal(bar.data.hidden, true)
    page.data.modalOpen = false
    bar.syncSelected(0)
    assert.equal(bar.data.hidden, false)
    bar.data.hidden = true
    global.getCurrentPages = () => [{ route: 'pages/calendar/calendar', data: {} }]
    bar.syncSelected(0)
    assert.equal(bar.data.hidden, true)
  } finally {
    if (previous) global.getCurrentPages = previous
    else delete global.getCurrentPages
  }
})

test('the Today drawer hides its dock even before the page stack exposes its route', () => {
  const previous = global.getCurrentPages
  global.getCurrentPages = () => []
  try {
    const bar = barInstance()
    const page = { data: { feedOpen: true }, getTabBar: () => bar }
    syncPageTab(page, 0)
    assert.equal(bar.data.hidden, true)
    tabDefinition.lifetimes.ready.call(bar)
    assert.equal(bar.data.hidden, true)
    page.data.feedOpen = false
    syncPageTab(page, 0)
    assert.equal(bar.data.hidden, false)
  } finally {
    if (previous) global.getCurrentPages = previous
    else delete global.getCurrentPages
  }
})
