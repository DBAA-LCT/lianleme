// 作者：DBAA-LCT｜个人模式回归测试
const assert = require('node:assert/strict')
const test = require('node:test')
const config = require('../miniprogram/config')
const { socialEnabled, defaultProjectVisibility } = require('../miniprogram/utils/social-mode')
const { showsTodayTopic, setShowsTodayTopic } = require('../miniprogram/utils/topic-preference')
const { UNSET_ICON } = require('../miniprogram/utils/project-icons')

test('personal mode is the default and forces new projects private', () => {
  assert.equal(config.SOCIAL_ENABLED, false)
  assert.equal(socialEnabled(), false)
  assert.equal(defaultProjectVisibility('friends'), 'private')
  assert.equal(defaultProjectVisibility('public'), 'private')
  const storage = new Map([['display:today-topic', true]])
  global.wx = {
    getStorageSync: key => storage.get(key),
    setStorageSync: (key, value) => storage.set(key, value)
  }
  setShowsTodayTopic(true)
  assert.equal(showsTodayTopic(), false)
})

const apiPath = require.resolve('../miniprogram/api/request')
const api = { request: async () => [], errorToast() {} }
require.cache[apiPath] = { id: apiPath, filename: apiPath, loaded: true, exports: api }
const createPath = require.resolve('../miniprogram/pages-projects/create/create.js')
delete require.cache[createPath]
let createDefinition
const previousPage = global.Page
global.Page = page => { createDefinition = page }
require('../miniprogram/pages-projects/create/create.js')
global.Page = previousPage

function createPage() {
  const calls = []
  const app = { globalData: {} }
  global.getApp = () => app
  global.wx = { showToast() {}, navigateBack() {}, switchTab() {}, redirectTo() {} }
  const page = {
    ...createDefinition,
    data: { ...createDefinition.data },
    setData(patch) { Object.assign(this.data, patch) }
  }
  api.request = async (...args) => {
    calls.push(args)
    return args[0] === '/projects?include_hidden=true' ? [] : { id: 'created' }
  }
  return { page, calls, app }
}

test('creating a todo in personal mode posts a private project and keeps private reuse', async () => {
  const { page, calls } = createPage()
  assert.equal(page.data.socialEnabled, false)
  await page.onLoad()
  page.setTitle({ detail: { value: '读书' } })
  await page.submit()
  assert.deepEqual(calls.find(call => call[0] === '/projects' && call[1] === 'POST')[2], {
    title: '读书', emoji: UNSET_ICON, color: '#FFFFFF', visibility: 'private'
  })
  page.onUnload()

  const reused = createPage()
  reused.page.knownProjects = [
    { id: 'legacy', title: '练了么', visibility: 'friends', can_invite: true },
    { id: 'mine', title: '练了么', visibility: 'private' }
  ]
  reused.page.setTitle({ detail: { value: '练' } })
  assert.equal(reused.page.data.existingProject.id, 'mine')
  assert.equal(reused.calls.length, 0)
})

// 随笔面板需要本机草稿存储与登录态；这里只验证个人模式下可见范围被锁定为仅自己。
let app, storage, notices, requests, post, events
const checkinApi = {
  async request(...args) {
    requests.push(args)
    return { ...post, image_urls: [...post.image_urls] }
  },
  async downloadImage(url) { return 'preview:' + url },
  async upload() { return '/images/files/new.jpg' },
  errorToast(error) { notices.push(error.message) }
}
require.cache[apiPath] = { id: apiPath, filename: apiPath, loaded: true, exports: checkinApi }
let sheetDefinition
global.Component = value => { sheetDefinition = value }
delete require.cache[require.resolve('../miniprogram/components/checkin-note-sheet/index.js')]
require('../miniprogram/components/checkin-note-sheet/index.js')

test('personal mode locks check-in notes to private even for legacy friend projects', async () => {
  storage = new Map(); notices = []; requests = []; events = []
  post = {
    id: 'note-a', content: '原内容', image_urls: [], local_date: require('../miniprogram/utils/habit-calendar').beijingTodayKey(),
    project_id: 'reading', private_project: false, member_project: true, note_private: false
  }
  app = { globalData: { user: { id: 'alice' } }, sessionVersion: 0, ensureLogin: async () => {} }
  app.getProfile = async () => app.globalData.user
  global.getApp = () => app
  global.wx = {
    getWindowInfo: () => ({ windowHeight: 800 }),
    getStorageSync: key => structuredClone(storage.get(key)),
    setStorageSync: (key, value) => storage.set(key, structuredClone(value)),
    removeStorageSync: key => storage.delete(key),
    getStorageInfoSync: () => ({ keys: [...storage.keys()] }),
    showToast: ({ title }) => notices.push(title),
    getFileSystemManager: () => ({ access: ({ success }) => success() })
  }
  const editor = {
    ...sheetDefinition.methods,
    data: { ...structuredClone(sheetDefinition.data), checkinId: 'note-a' },
    setData(patch) { Object.assign(this.data, patch) },
    selectComponent: () => null,
    triggerEvent: name => events.push(name)
  }
  await editor.load()
  assert.equal(editor.data.post.private_project, true)
  assert.equal(editor.data.post.member_project, false)
  assert.equal(editor.data.notePrivate, true)
  assert.equal(editor.data.todayTopic, '')
  assert.equal(requests.some(([url]) => url.includes('today-topic')), false)
  editor.togglePrivate()
  assert.equal(editor.data.notePrivate, true)
  await editor.save({ detail: { value: '仅自己可见' } })
  assert.deepEqual(requests.at(-1), ['/checkins/note-a', 'PATCH', {
    content: '仅自己可见', image_urls: [], note_private: true
  }])
  assert.deepEqual(events, ['saved'])
})

test('personal mode hides checklist sharing entry points', async () => {
  const checklistShare = require('../miniprogram/pages/spider-track-preview/checklist-share')
  let opened = false
  const page = {
    data: { projects: [{ id: 'a', title: '读书' }], selectionDate: '2026-12-18' },
    setData() { opened = true }
  }
  checklistShare.openChecklistShare.call(page)
  assert.equal(opened, false)

  global.getApp = () => ({ globalData: {}, sessionVersion: 0 })
  const todayCards = require('../miniprogram/pages/spider-track-preview/today-cards')
  const card = {
    id: 'reading', title: '读书', emoji: '📚', color: '#FFFFFF', visibility: 'private', favorite: true,
    my_checkin: null, my_checkins: [], today_users: [], checked_today: false
  }
  const today = {
    ...todayCards,
    data: { selectionDate: require('../miniprogram/utils/habit-calendar').beijingTodayKey(), projects: [], activeCard: [], activeId: '', reminderEditor: null, recordHistoryId: '' },
    mediaCache: null,
    reminderRenewals: null,
    loadCardAvatars() {},
    scheduleReminderRefresh() {},
    setData(patch, callback) { Object.assign(this.data, patch); callback?.() }
  }
  todayCards.showProjects.call(today, [card])
  assert.equal(today.data.hasShareableProjects, false)

  config.SOCIAL_ENABLED = true
  try {
    todayCards.showProjects.call(today, [card])
    assert.equal(today.data.hasShareableProjects, true)
    assert.equal(showsTodayTopic(), true)
    assert.equal(defaultProjectVisibility('friends'), 'friends')
  } finally {
    config.SOCIAL_ENABLED = false
  }
})

test('personal mode hides the public badge on cards and today checklist', () => {
  const fs = require('node:fs')
  const root = require('node:path').join(__dirname, '../miniprogram')
  const read = file => fs.readFileSync(require('node:path').join(root, file), 'utf8')
  const deck = read('components/stack-deck/index.wxml')
  assert.ok(deck.includes("activeItem.visibility === 'public' && socialEnabled ? 'has-public-badge'"))
  assert.ok(deck.includes("{{socialEnabled && activeItem.visibility === 'public'}}"))
  const queue = read('utils/today-workbench.wxml')
  assert.ok(queue.includes("{{socialEnabled && item.visibility === 'public'}}"))
  const today = read('pages/spider-track-preview/index.wxml')
  assert.ok(/todayQueueRows[^\n]*socialEnabled/.test(today))
})

test('personal mode hides UID search in plan management and sharing lesson in the guide', async () => {
  const features = require('../miniprogram/pages-account/getting-started/features')
  assert.equal(features.some(feature => feature.id === 'sharing'), false)
  assert.equal(features.find(feature => feature.id === 'projects').introduction.includes('UID'), false)

  const scheduleApiPath = require.resolve('../miniprogram/api/schedule')
  const requests = []
  const scheduleApi = {
    getPlanProjects: async () => [],
    getPlanEvents: async () => [],
    importProjectUid: async uid => { requests.push(['import', uid]); return { project_id: 'p' } },
    includePlanToday: async () => {},
    removePlanProject: async () => {},
    setPlanSchedule: async () => {},
    setPlanScheduleTime: async () => {},
    arrangePlanProject: async () => {}
  }
  require.cache[scheduleApiPath] = { id: scheduleApiPath, filename: scheduleApiPath, loaded: true, exports: scheduleApi }
  const managerPath = require.resolve('../miniprogram/pages-projects/plan-manager/index.js')
  delete require.cache[managerPath]
  let managerDefinition
  global.Page = page => { managerDefinition = page }
  require('../miniprogram/pages-projects/plan-manager/index.js')
  global.getApp = () => ({ globalData: { user: { id: 'me' } }, ensureLogin: async () => {} })
  const manager = {
    ...managerDefinition,
    data: { ...managerDefinition.data },
    setData(patch) { Object.assign(this.data, patch) }
  }
  assert.equal(manager.data.socialEnabled, false)
  manager.setQuery({ detail: { value: 'A1B2C3D4E5F6' } })
  clearTimeout(manager.uidTimer)
  await manager.searchUid()
  assert.deepEqual(requests, [])
})

test('personal mode still opens the project detail page from the card title', () => {
  const pagePath = require.resolve('../miniprogram/pages/spider-track-preview/index.js')
  delete require.cache[pagePath]
  let definition
  const previousPage = global.Page
  global.Page = page => { definition = page }
  global.getApp = () => ({ globalData: { user: { id: 'me' } }, ensureLogin: async () => {} })
  try {
    require(pagePath)
  } finally {
    global.Page = previousPage
  }
  const navigations = []
  global.wx = { navigateTo: ({ url }) => navigations.push(url) }
  const page = {
    ...definition,
    data: { ...definition.data, activeCard: [{ id: 'reading', can_manage_uid: true, visibility: 'private' }] }
  }
  page.openProjectInvite({ detail: { id: 'reading' } })
  assert.deepEqual(navigations, ['/pages-projects/plan-schedule/index?id=reading'])
})

test('personal mode hides the step visibility description in project detail', () => {
  const wxml = require('node:fs').readFileSync(require('node:path').join(__dirname, '../miniprogram/pages-projects/plan-schedule/index.wxml'), 'utf8')
  assert.ok(wxml.includes('<text wx:if="{{socialEnabled}}" class="werun-help">'))
})

test('personal mode keeps check-in sharing as the private invite channel', () => {
  const pagePath = require.resolve('../miniprogram/pages/spider-track-preview/index.js')
  delete require.cache[pagePath]
  let definition
  const previousPage = global.Page
  global.Page = page => { definition = page }
  global.getApp = () => ({ globalData: { user: { id: 'me' } }, ensureLogin: async () => {} })
  try {
    require(pagePath)
  } finally {
    global.Page = previousPage
  }
  const navigations = []
  global.wx = { navigateTo: ({ url }) => navigations.push(url) }
  const page = {
    ...definition,
    data: {
      ...definition.data,
      activeCard: [{ id: 'reading', can_share_checkins: true, visibility: 'private', my_checkin: { id: 'c1' } }]
    }
  }
  page.shareCheckin({ detail: { id: 'c1' } })
  assert.deepEqual(navigations, ['/pages-projects/share-preview/share-preview?id=c1'])
  const fs = require('node:fs')
  const root = require('node:path').join(__dirname, '../miniprogram')
  const read = file => fs.readFileSync(require('node:path').join(root, file), 'utf8')
  assert.ok(read('components/stack-deck/index.wxml').includes("wx:if=\"{{activeItem.checked_today && activeItem.my_checkin.id"))
  assert.ok(read('pages/spider-track-preview/index.wxml').includes("shareable=\"{{item.isTodayMine"))
  assert.ok(read('pages/calendar/statistics-page.js').includes('const shareable = date === this.data.today'))
  assert.ok(read('pages-history/habit-detail/habit-detail.js').includes('const shareable = !!(entry.can_share_checkins || entry.shareable)'))
})

test('personal mode shows a one-time notice about social features on enter', () => {
  const fs = require('node:fs')
  const root = require('node:path').join(__dirname, '../miniprogram')
  const read = file => fs.readFileSync(require('node:path').join(root, file), 'utf8')
  const storage = new Map()
  global.wx = {
    getStorageSync: key => storage.get(key),
    setStorageSync: (key, value) => storage.set(key, value)
  }
  const { shouldShowSocialNotice, markSocialNoticeShown } = require('../miniprogram/utils/social-notice')
  assert.equal(shouldShowSocialNotice(), true)
  markSocialNoticeShown()
  assert.equal(shouldShowSocialNotice(), false)

  storage.clear()
  const pagePath = require.resolve('../miniprogram/pages/spider-track-preview/index.js')
  delete require.cache[pagePath]
  let definition
  const previousPage = global.Page
  global.Page = page => { definition = page }
  global.getApp = () => ({ globalData: { user: { id: 'me' } }, ensureLogin: async () => {} })
  try {
    require(pagePath)
  } finally {
    global.Page = previousPage
  }
  const page = {
    ...definition,
    data: { ...definition.data },
    setData(patch) { Object.assign(this.data, patch) }
  }
  assert.equal(page.data.socialNoticeOpen, false)
  assert.equal(page.maybeShowSocialNotice(), true)
  assert.equal(page.data.socialNoticeOpen, true)
  assert.ok(read('pages/spider-track-preview/index.js').includes('const noticeOpen = this.maybeShowSocialNotice()'))
  assert.equal(page.maybeShowSocialNotice(), true)
  page.dismissSocialNotice()
  assert.equal(page.data.socialNoticeOpen, false)
  assert.equal(page.maybeShowSocialNotice(), false)

  storage.clear()
  config.SOCIAL_ENABLED = true
  try {
    assert.equal(shouldShowSocialNotice(), false)
  } finally {
    config.SOCIAL_ENABLED = false
  }

  const wxml = read('pages/spider-track-preview/index.wxml')
  assert.ok(wxml.includes('由于一些原因，公开待办、邀请待办、好友随笔、待办UID等有社交属性的功能都会离开我们一段时间。你的待办、你的打卡状态、你的随笔，只有你自己可以看到。但是您已经定好的日程和待办都不会被删除，已加入的待办会变为您的私人待办。感谢您的使用。'))
  assert.ok(wxml.includes('——「你练了么」'))
  assert.ok(wxml.includes('wx:if="{{socialNoticeOpen}}"'))
  assert.ok(wxml.includes('bindtap="dismissSocialNotice"'))
  assert.ok(read('pages/spider-track-preview/index.wxss').includes('@import "../../utils/social-notice.wxss"'))
})
