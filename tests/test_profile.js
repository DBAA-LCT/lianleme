// 作者：DBAA-LCT｜个人中心回归测试
const assert = require('node:assert/strict')
const test = require('node:test')

const calls = []
const apiPath = require.resolve('../miniprogram/api/request')
require.cache[apiPath] = { id: apiPath, filename: apiPath, loaded: true, exports: {
  upload: async path => { calls.push(['upload', path]); return '/images/files/avatar.png' },
  request: async (...args) => { calls.push(['request', ...args]); return {} },
  errorToast: error => { throw error }
} }

let definition
const app = { ensureLogin: async () => {}, globalData: {} }
global.getApp = () => app
global.Page = page => { definition = page }
global.wx = { showLoading() {}, hideLoading() {}, showToast() {} }
require('../miniprogram/pages/profile/profile.js')
const profilePage = definition
require('../miniprogram/pages-account/profile-detail/index.js')

function makePage(page = definition) {
  calls.length = 0
  return { ...page, userId: 'user-1',
    data: { ...page.data, nickname: '原昵称', profileReady: true },
    setData(patch, callback) { Object.assign(this.data, patch); if (callback) callback() } }
}

test('desktop code requires a tap, clears after use or expiry and never renews itself', async t => {
  const page = makePage()
  const api = require.cache[apiPath].exports
  let now = 10000
  let tick
  t.mock.method(Date, 'now', () => now)
  t.mock.method(global, 'setInterval', callback => { tick = callback; return 12 })
  t.mock.method(global, 'clearInterval', () => {})
  t.mock.method(api, 'request', async path => {
    calls.push(path)
    if (path === '/me') return { nickname: 'test' }
    if (path === '/auth/web/code/status') return { active: false }
    return { code: '001234567', expires_in: 60 }
  })
  await page.onLoad()
  assert.deepEqual(calls, ['/me'])
  await Promise.all([page.getCode(), page.getCode()])
  assert.equal(page.data.loginCode, '001 234 567')
  now += 3000
  await tick()
  assert.equal(page.data.loginCode, '')
  await page.getCode()
  now += 60000
  await tick()
  await tick()
  assert.equal(page.data.loginCode, '')
  assert.deepEqual(calls, ['/me', '/auth/web/code', '/auth/web/code/status', '/auth/web/code'])
  const pending = page.getCode()
  page.onHide()
  await pending
  assert.equal(page.data.loginCode, '')
})

test('avatar and nickname are drafted together and saved with one profile update', async () => {
  const page = makePage()
  page.editProfile()
  page.onChooseAvatar({ detail: { avatarUrl: 'wxfile://chosen-avatar' } })
  assert.deepEqual(calls, [])
  assert.equal(page.data.nickname, '\u539f\u6635\u79f0')
  await page.save({ detail: { value: { nickname: 'Wechat name' } } })
  assert.deepEqual(calls, [
    ['upload', 'wxfile://chosen-avatar'],
    ['request', '/me', 'PATCH', { nickname: 'Wechat name', avatar_url: '/images/files/avatar.png' }]
  ])
  assert.equal(page.data.avatarPath, 'wxfile://chosen-avatar')
  assert.equal(page.data.nickname, 'Wechat name')
  assert.equal(page.data.editingProfile, false)
})

test('a suggested or typed nickname uses the existing save flow', async () => {
  const page = makePage()
  page.editProfile()
  page.setNickname({ detail: { value: '微信昵称' } })
  await page.save()
  assert.deepEqual(calls, [['request', '/me', 'PATCH', { nickname: '微信昵称' }]])
  assert.equal(page.savedNickname, '微信昵称')
  assert.equal(page.data.nickname, '微信昵称')
  assert.equal(page.data.editingProfile, false)
})

test('cancelling inline nickname editing keeps the saved identity and makes no request', () => {
  const page = makePage()
  page.editProfile()
  page.setNickname({ detail: { value: '未保存' } })
  page.onChooseAvatar({ detail: { avatarUrl: 'wxfile://unsaved' } })
  assert.equal(page.data.nickname, '原昵称')
  page.cancelProfile()
  assert.equal(page.data.editingProfile, false)
  assert.equal(page.data.nickname, '原昵称')
  page.editProfile()
  assert.equal(page.data.nicknameDraft, '原昵称')
  assert.equal(page.data.avatarDraftPath, page.data.avatarPath)
  assert.deepEqual(calls, [])
})

test('failed nickname saving keeps the draft available for retry', async () => {
  const page = makePage()
  const api = require.cache[apiPath].exports
  const originalRequest = api.request
  page.editProfile()
  page.setNickname({ detail: { value: '新昵称' } })
  api.request = async () => { throw new Error('offline') }
  try {
    await assert.rejects(page.save(), /offline/)
    assert.equal(page.data.editingProfile, true)
    assert.equal(page.data.nicknameDraft, '新昵称')
    assert.equal(page.data.nickname, '原昵称')
    assert.equal(page.data.saving, false)
  } finally { api.request = originalRequest }
})

test('a failed profile update keeps both drafts and reuses its uploaded avatar on retry', async () => {
  const page = makePage()
  const api = require.cache[apiPath].exports
  const originalRequest = api.request
  page.editProfile()
  page.onChooseAvatar({ detail: { avatarUrl: 'wxfile://retry-avatar' } })
  page.setNickname({ detail: { value: 'New name' } })
  api.request = async () => { throw new Error('offline') }
  try {
    await assert.rejects(page.save(), /offline/)
    assert.equal(page.data.avatarPath, '')
    assert.equal(page.data.avatarDraftPath, 'wxfile://retry-avatar')
    assert.equal(page.data.nickname, '\u539f\u6635\u79f0')
    assert.equal(page.data.editingProfile, true)
    api.request = originalRequest
    await page.save()
    assert.equal(calls.filter(call => call[0] === 'upload').length, 1)
    assert.deepEqual(calls[1], ['request', '/me', 'PATCH', { nickname: 'New name', avatar_url: '/images/files/avatar.png' }])
  } finally { api.request = originalRequest }
})

test('failed avatar upload cannot partially save the nickname', async () => {
  const page = makePage()
  const api = require.cache[apiPath].exports
  const originalUpload = api.upload
  page.editProfile()
  page.onChooseAvatar({ detail: { avatarUrl: 'wxfile://failed-avatar' } })
  page.setNickname({ detail: { value: 'New name' } })
  api.upload = async () => { throw new Error('upload failed') }
  try {
    await assert.rejects(page.save(), /upload failed/)
    assert.deepEqual(calls, [])
    assert.equal(page.data.nickname, '\u539f\u6635\u79f0')
    assert.equal(page.data.nicknameDraft, 'New name')
    assert.equal(page.data.editingProfile, true)
    assert.equal(page.data.saving, false)
  } finally { api.upload = originalUpload }
})

test('choosing an avatar while editing the nickname preserves both drafts', () => {
  const page = makePage()
  page.editProfile()
  page.setNickname({ detail: { value: 'Pending name' } })
  page.chooseAvatar({ detail: { avatarUrl: 'wxfile://pending-avatar' } })
  assert.equal(page.data.editingProfile, true)
  assert.equal(page.data.avatarDraftPath, 'wxfile://pending-avatar')
  assert.equal(page.data.nicknameDraft, 'Pending name')
  assert.deepEqual(calls, [])
})


test('profile load failure shows a retry state instead of placeholder identity', async () => {
  const page = makePage(profilePage)
  const api = require.cache[apiPath].exports
  const originalRequest = api.request
  api.request = async () => { throw new Error('offline') }
  try {
    await assert.rejects(page.reloadProfile(), /offline/)
    assert.equal(page.data.profileLoading, false)
    assert.equal(page.data.profileError, true)
  } finally { api.request = originalRequest }
})


test('profile paints its loading state before starting requests on tab entry', async () => {
  const page = makePage(profilePage)
  const api = require.cache[apiPath].exports
  const originalRequest = api.request
  const originalNextTick = global.wx.nextTick
  let afterPaint
  api.request = async (...args) => {
    calls.push(['request', ...args])
    if (args[0] === '/me/statistics/projects') return []
    return { id: 'user-1', nickname: '原昵称', avatar_url: '' }
  }
  global.wx.nextTick = callback => { afterPaint = callback }
  try {
    page.onShow()
    assert.equal(page.data.profileLoading, true)
    assert.deepEqual(calls, [])
    afterPaint()
    await new Promise(resolve => setImmediate(resolve))
    assert.deepEqual(calls, [['request', '/me']])
    assert.equal(page.data.profileLoading, false)
  } finally {
    api.request = originalRequest
    if (originalNextTick) global.wx.nextTick = originalNextTick
    else delete global.wx.nextTick
  }
})

test('choosing an avatar from the details opens editing with the current nickname', () => {
  const page = makePage()
  page.chooseAvatar({ detail: { avatarUrl: 'wxfile://new-avatar' } })
  assert.equal(page.data.nicknameDraft, '原昵称')
  assert.equal(page.data.avatarDraftPath, 'wxfile://new-avatar')
  assert.equal(page.data.editingProfile, true)
  assert.deepEqual(calls, [])
})

test('the profile entries lead directly to projects, subscriptions, about and settings', () => {
  const page = makePage(profilePage)
  const destinations = []
  global.wx.navigateTo = ({ url }) => destinations.push(url)
  try {
    page.openProjects()
    page.openSubscriptions()
    page.openAbout()
    page.openSettings()
  } finally {
    delete global.wx.navigateTo
  }
  assert.deepEqual(destinations, ['/pages-projects/plan-manager/index', '/pages-account/subscriptions/index',
    '/pages-account/about/index', '/pages-account/settings/index'])
})

test('subscription management groups matching times and closes only the confirmed reminder', async t => {
  const profileDetail = definition
  require('../miniprogram/pages-account/subscriptions/index.js')
  const page = makePage(definition)
  definition = profileDetail
  const api = require.cache[apiPath].exports
  let reminders = [
    { id: 'deadline', kind: 'deadline', scheduled_at: '2026-11-23T16:15:00Z', status: 'pending' },
    { id: 'sending', kind: 'checkin', scheduled_at: '2026-11-23T12:00:45Z', status: 'sending' },
    { id: 'checkin', kind: 'checkin', scheduled_at: '2026-11-23T12:00:00Z', status: 'pending' }
  ]
  let confirm = false
  const toggleOff = kind => ({ detail: { value: false }, currentTarget: { dataset: {
    id: kind, kind, date: kind === 'deadline' ? '2026-11-24' : '2026-11-23', time: kind === 'deadline' ? '00:15' : '20:00'
  } } })
  global.wx.getSetting = ({ withSubscriptions, success }) => {
    assert.equal(withSubscriptions, true)
    success({ subscriptionsSetting: { mainSwitch: true } })
  }
  global.wx.openSetting = ({ withSubscriptions, success }) => {
    assert.equal(withSubscriptions, true)
    success()
  }
  global.wx.showModal = ({ success }) => success({ confirm })
  t.after(() => {
    delete global.wx.getSetting
    delete global.wx.openSetting
    delete global.wx.showModal
  })
  const request = t.mock.method(api, 'request', async (path, method) => {
    if (method !== 'DELETE') {
      assert.equal(path, '/me/subscription-reminders')
      return reminders
    }
    const kind = path === '/me/reminders/checkin?keep_choice=true' ? 'checkin' : 'deadline'
    if (kind === 'deadline') assert.equal(path, '/me/plan/deadline-reminders/deadline')
    reminders = reminders.filter(row => row.id !== kind)
  })
  await page.onShow()
  page.openWechatSettings()
  assert.equal(page.data.permission, '已开启')
  const timeline = () => page.data.reminderDays.map(day => [
    day.date, day.slots.map(slot => [slot.time, slot.reminders.map(row => row.id)])
  ])
  assert.deepEqual(timeline(), [['2026-11-23', [['20:00', ['checkin', 'sending']]]], ['2026-11-24', [['00:15', ['deadline']]]]])
  await page.cancelReminder(toggleOff('checkin'))
  assert.equal(request.mock.callCount(), 1)
  assert.equal(page.data.cancellingId, '')
  confirm = true
  await page.cancelReminder(toggleOff('checkin'))
  assert.deepEqual(timeline(), [['2026-11-23', [['20:00', ['sending']]]], ['2026-11-24', [['00:15', ['deadline']]]]])
  await page.cancelReminder(toggleOff('deadline'))
  assert.deepEqual(timeline(), [['2026-11-23', [['20:00', ['sending']]]]])
})

test('the check-in profile prompt opens the editor once after loading the profile', async () => {
  const page = makePage(profilePage)
  const api = require.cache[apiPath].exports
  const original = api.request
  const destinations = []
  global.wx.navigateTo = ({ url }) => destinations.push(url)
  api.request = async () => ({ id: 'user-1', nickname: '小林', avatar_url: '' })
  app.globalData.openProfileEditor = true
  try {
    await page.reloadProfile()
    assert.equal(app.globalData.openProfileEditor, undefined)
    await page.reloadProfile()
    assert.deepEqual(destinations, ['/pages-account/profile-detail/index'])
  } finally {
    api.request = original
    delete global.wx.navigateTo
    delete app.globalData.openProfileEditor
  }
})
