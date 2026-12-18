// 作者：DBAA-LCT｜创建待办回归测试
// 这些用例覆盖分享、组队、话题等社交能力：测试期间打开社交开关，个人模式用例见 test_personal_mode.js。
require('../miniprogram/config').SOCIAL_ENABLED = true
const assert = require('node:assert/strict')
const test = require('node:test')
const { existsSync } = require('node:fs')
const { join } = require('node:path')
const apiPath = require.resolve('../miniprogram/api/request')
const { projectTint } = require('../miniprogram/utils/icon-tint')
const { UNSET_ICON, projectIconSource } = require('../miniprogram/utils/project-icons')
const calls = []
const api = { request: async () => [], errorToast: () => {} }
require.cache[apiPath] = { id: apiPath, filename: apiPath, loaded: true, exports: api }
let definition
const app = { globalData: {} }
global.getApp = () => app
global.Page = page => { definition = page }
require('../miniprogram/pages-projects/create/create.js')

function page() {
  calls.length = 0
  global.wx = { showToast() {}, navigateBack() {}, switchTab() {} }
  app.globalData = {}
  return { ...definition, data: { ...definition.data }, setData(patch) { Object.assign(this.data, patch) } }
}

test('two rows of suggested icons are available before expanding the full picker', () => {
  const p = page()
  assert.equal(p.data.suggestedEmoji.length, 12)
  const options = p.data.iconGroups.flatMap(group => group.items.map(item => item.value))
  assert.equal(new Set(options).size, 37)
  assert.equal(projectTint('📚', '#808080'), '#C8EBFF')
  assert.equal(projectTint('☀', '#808080'), projectTint('☀️', '#808080'))
  assert.equal(projectTint('💪🏽', '#808080'), projectTint('💪🏻', '#808080'))
  assert.equal(projectTint('unknown', '#CF1020'), '#FFD7DF')
  assert.ok(p.data.suggestedEmoji.every(item => options.includes(item.value)))
  for (const value of options) {
    const src = projectIconSource(value)
    assert.equal(projectTint(value, '#808080') === '#F1EFEB', value === UNSET_ICON)
    const { pathname } = new URL(src)
    assert.match(pathname, /^\/static\/miniprogram\/(?:notion-projects|project-icons)\//)
    assert.ok(existsSync(join(__dirname, '..', pathname)), src)
  }
  assert.equal(p.data.previewTitle, '___了么')
  assert.equal(p.data.emoji, UNSET_ICON)
  assert.equal(p.data.emojiOpen, false)
  p.pickEmoji({ currentTarget: { dataset: { value: '📚' } } })
  assert.equal(p.data.emoji, '📚')
  p.toggleEmojiPicker()
  assert.equal(p.data.emojiOpen, true)
  p.pickEmoji({ currentTarget: { dataset: { value: '🐈' } } })
  assert.equal(p.data.emoji, '📚')
  p.pickEmoji({ currentTarget: { dataset: { value: '🚴🏻' } } })
  assert.equal(p.data.emoji, '🚴🏻')
  assert.equal(p.data.emojiOpen, false)
  p.pickEmoji({ currentTarget: { dataset: { value: UNSET_ICON } } })
  assert.equal(p.data.emoji, UNSET_ICON)
  p.setTitle({ detail: { value: '早睡了么' } })
  assert.equal(p.data.previewTitle, '早睡了么')
  p.setTitle({ detail: { value: '' } })
  assert.equal(p.data.previewTitle, '___了么')
})

test('an owned invitation project is reused instead of posting another project', async () => {
  const p = page()
  api.request = async (...args) => {
    calls.push(args)
    return args[0] === '/projects?include_hidden=true' ? [{ id: 'shared', title: '练了么', visibility: 'friends', can_invite: true }] : {}
  }
  p.setTitle({ detail: { value: '  练了么  ' } })
  try {
    await p.submit()
    assert.equal(p.data.existingProject.id, 'shared')
    assert.ok(calls.some(call => call[0] === '/me/plan/projects/shared/include-today' && call[1] === 'PUT'))
    assert.equal(app.globalData.planCheckinProjectId, 'shared')
    assert.equal(calls.some(call => call[0] === '/projects' && call[1] === 'POST'), false)
  } finally { p.onUnload() }
})

test('existing personal and legacy public projects do not match a new invite-only project', () => {
  const p = page()
  p.knownProjects = [
    { id: 'mine', title: '练了么', visibility: 'private' },
    { id: 'legacy', title: '练了么', visibility: 'public' }
  ]
  p.setTitle({ detail: { value: '练' } })
  assert.equal(p.data.existingProject, null)
})

test('a same-named owned project created concurrently becomes a reuse suggestion after a 409', async () => {
  const p = page()
  let reads = 0
  api.request = async (path, method) => {
    if (method === 'POST') throw Object.assign(new Error('这个打卡项已经存在'), { statusCode: 409 })
    reads++
    return reads === 1 ? [] : [{ id: 'new-shared', title: '练了么', visibility: 'friends', can_invite: true }]
  }
  p.setTitle({ detail: { value: '练' } })
  await p.submit()
  assert.equal(p.data.existingProject.id, 'new-shared')
  assert.equal(p.data.submitting, false)
})

test('a new friends project opens its invite and does not reuse a joined project', async () => {
  const p = page()
  const navigations = []
  wx.redirectTo = options => navigations.push(options.url)
  api.request = async (...args) => {
    calls.push(args)
    return args[1] === 'POST' ? { id: 'owned', visibility: 'friends' } :
      [{ id: 'joined', title: '练了么', visibility: 'friends', can_invite: false, can_manage_invite: true }]
  }
  p.setTitle({ detail: { value: '练' } })
  await p.submit()
  assert.equal(p.data.existingProject, null)
  const payload = calls.find(call => call[0] === '/projects' && call[1] === 'POST')[2]
  assert.equal(payload.visibility, 'friends')
  assert.equal(payload.emoji, UNSET_ICON)
  assert.equal(payload.color, '#FFFFFF')
  assert.deepEqual(navigations, ['/pages-projects/plan-schedule/index?id=owned'])
})

test('creating from Today selects the new daily project and returns directly to Today', async () => {
  const p = page()
  const navigations = []
  wx.switchTab = options => navigations.push(options.url)
  api.request = async (path, method, body) => {
    if (path === '/projects?include_hidden=true') return []
    calls.push([path, method, body])
    return { id: 'reading' }
  }
  await p.onLoad({ from: 'today' })
  p.setTitle({ detail: { value: '读书' } })
  await p.submit()
  assert.deepEqual(calls, [['/projects', 'POST', {
    title: '读书', emoji: UNSET_ICON, color: '#FFFFFF', visibility: 'friends'
  }]])
  assert.equal(app.globalData.planCheckinProjectId, 'reading')
  assert.deepEqual(navigations, ['/pages/spider-track-preview/index'])
})

test('quick creation saves the selected deadline with the new todo', async () => {
  const p = page()
  wx.redirectTo = () => {}
  api.request = async (path, method, body) => {
    if (method !== 'POST') return []
    calls.push([path, method, body])
    return { id: 'reading' }
  }
  p.setTitle({ detail: { value: '读书' } })
  p.pickTimeMode({ detail: { value: '2' } })
  p.pickTime({ currentTarget: { dataset: { field: 'deadline' } }, detail: { value: '17:30' } })
  await p.submit()
  assert.deepEqual(calls[0][2].plan_time, { deadline: '17:30' })
})

test('discovering a hidden same-name project offers recovery without creating or automatically restoring it', async () => {
  const p = page()
  const hidden = { id: 'hidden-project', title: '练了么', visibility: 'friends', can_invite: true, hidden: true }
  api.request = async (...args) => {
    calls.push(args)
    assert.equal(args[0], '/projects?include_hidden=true')
    assert.equal(args[1], undefined)
    return [hidden]
  }
  p.setTitle({ detail: { value: '练' } })
  await p.submit()
  assert.equal(p.data.existingProject.id, hidden.id)
  assert.equal(p.data.existingProject.hidden, true)
  assert.equal(p.data.submitting, false)
  assert.equal(calls.length, 1)
  assert.equal(app.globalData.planCheckinProjectId, undefined)
})

test('explicit recovery restores the original project and adds only today before opening execution', async () => {
  const p = page()
  const hidden = { id: 'hidden-project', title: '练了么', visibility: 'friends', can_invite: true, hidden: true }
  p.knownProjects = [hidden]
  p.setTitle({ detail: { value: '练' } })
  const navigations = []
  wx.switchTab = options => navigations.push(options.url)
  api.request = async (...args) => {
    calls.push(args)
    return args[0] === '/projects?include_hidden=true' ? [hidden] : {}
  }
  await p.restoreExisting()
  assert.deepEqual(calls.map(call => call.slice(0, 3)), [
    ['/projects?include_hidden=true'],
    ['/projects/hidden-project/hidden', 'PUT', { hidden: false }],
    ['/me/plan/projects/hidden-project/include-today', 'PUT', undefined]
  ])
  assert.equal(app.globalData.planCheckinProjectId, hidden.id)
  assert.deepEqual(navigations, ['/pages/spider-track-preview/index'])
  assert.equal(calls.some(call => call[0] === '/projects' && call[1] === 'POST'), false)
})

test('failed recovery keeps the explicit recovery action retryable and never adds a still-hidden project', async () => {
  const p = page()
  const hidden = { id: 'hidden-project', title: '练了么', visibility: 'friends', can_invite: true, hidden: true }
  p.knownProjects = [hidden]
  p.setTitle({ detail: { value: '练' } })
  api.request = async (...args) => {
    calls.push(args)
    if (args[0] === '/projects?include_hidden=true') return [hidden]
    throw new Error('网络暂时不可用')
  }
  await p.restoreExisting()
  assert.equal(p.data.submitting, false)
  assert.equal(p.data.existingProject.hidden, true)
  assert.equal(p.data.submitError, '网络暂时不可用')
  assert.equal(calls.some(call => call[0].endsWith('/include-today')), false)
  assert.equal(app.globalData.planCheckinProjectId, undefined)
})
