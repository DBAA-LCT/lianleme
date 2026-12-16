// 作者：DBAA-LCT｜头像设置回归测试
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const test = require('node:test')
const vm = require('node:vm')

const root = path.join(__dirname, '../miniprogram')
const profile = { id: 'existing-user', nickname: '小林', avatar_url: null }

function loadDefinition(file, context) {
  let definition
  const register = value => { definition = value }
  vm.runInNewContext(fs.readFileSync(path.join(root, file), 'utf8'), { App: register, Page: register, ...context })
  return definition
}

test('concurrent avatar lookups reuse the stored profile', async () => {
  const calls = [], routes = []
  const app = loadDefinition('app.js', {
    wx: { getStorageSync: () => 'cached-token', reLaunch: ({ url, success }) => { routes.push(url); success() } },
    require: name => name === './config' ? { API_BASE: 'https://test' } : {
      request: async endpoint => { calls.push(endpoint); return profile }
    }
  })
  const results = await Promise.all([app.getProfile(), app.getProfile()])
  assert.deepEqual(results, [profile, profile])
  assert.deepEqual(calls, ['/me'])
  assert.deepEqual(routes, [])
})

function setupPage(profile) {
  const routes = [], uploads = [], updates = [], errors = []
  const app = { getProfile: async () => profile, globalData: {} }
  const api = {
    upload: async image => { uploads.push(image); return '/images/files/avatar.png' },
    request: async (endpoint, method, body) => {
      updates.push({ endpoint, method, ...body })
      return { ...profile, ...body }
    },
    errorToast: error => errors.push(error.message)
  }
  const definition = loadDefinition('pages-account/avatar-setup/avatar-setup.js', {
    require: name => name.endsWith('/api/request') ? api : require('../miniprogram/utils/' + name.split('/').at(-1)),
    getApp: () => app,
    wx: {
      reLaunch: ({ url, success }) => { routes.push(url); success() },
      navigateBack: ({ success }) => { routes.push('back'); success() }
    }
  })
  const page = { ...definition, data: { ...definition.data }, setData(patch) { Object.assign(this.data, patch) } }
  return { page, app, api, routes, uploads, updates, errors }
}

test('existing avatars skip setup without uploading or changing the account', async () => {
  const { page, routes, uploads, updates } = setupPage({ ...profile, avatar_url: '/images/files/existing.png' })
  await page.onLoad()
  assert.deepEqual(routes, ['/pages/spider-track-preview/index'])
  assert.deepEqual(uploads, [])
  assert.deepEqual(updates, [])
})

test('saving an avatar updates the existing profile and resumes the original share', async () => {
  const { page, app, api, routes, uploads, updates, errors } = setupPage(profile)
  const shareId = 'b'.repeat(32)
  await page.onLoad({ shareId })
  await page.save()
  assert.deepEqual(routes, [])
  page.chooseAvatar({ detail: { avatarUrl: '/temp/selected.png' } })

  const request = api.request
  api.request = async () => { throw new Error('离线') }
  await page.save()
  assert.deepEqual(errors, ['离线'])
  assert.deepEqual(routes, [])
  assert.equal(page.data.avatarPath, '/temp/selected.png')

  api.request = request
  await page.save()
  assert.deepEqual(uploads, ['/temp/selected.png'])
  assert.deepEqual(updates, [{ endpoint: '/me', method: 'PATCH', nickname: '小林', avatar_url: '/images/files/avatar.png' }])
  assert.equal(app.globalData.user.id, profile.id)
  assert.deepEqual(routes, ['/pages/spider-track-preview/index?shareId=' + shareId])
})

test('saving an optional avatar returns to the open note editor', async () => {
  const { page, app, routes } = setupPage(profile)
  await page.onLoad({ returnToEditor: '1' })
  page.chooseAvatar({ detail: { avatarUrl: '/temp/selected.png' } })
  await page.save()
  assert.equal(app.globalData.user.avatar_url, '/images/files/avatar.png')
  assert.deepEqual(routes, ['back'])
})

test('account deletion requires explicit confirmation and a fresh WeChat code', async () => {
  const requests = []
  let dialog, closed = 0
  const app = { accountClosed: false, getProfile: async () => ({ id: 'user-1' }),
    finishAccountDeletion(id) { assert.equal(id, 'user-1'); closed++ } }
  const definition = loadDefinition('pages-account/account-privacy/account-privacy.js', {
    getApp: () => app,
    require: name => name.endsWith('/config') ? { DEV_LOGIN: false } : {
      request: async (...args) => { requests.push(args) }
    },
    wx: { showModal: options => { dialog = options }, login: ({ success }) => success({ code: 'fresh-wechat-code' }) }
  })
  const page = { ...definition, data: { ...definition.data }, setData(patch) { Object.assign(this.data, patch) } }
  page.onLoad()
  page.confirmDeletion()
  await dialog.success({ confirm: false })
  dialog.complete()
  assert.deepEqual(requests, [])
  assert.equal(closed, 0)

  page.confirmDeletion()
  await dialog.success({ confirm: true })
  assert.deepEqual(JSON.parse(JSON.stringify(requests)), [
    ['/me', 'DELETE', { confirmation: '注销账号', code: 'fresh-wechat-code' }, true, false]
  ])
  assert.equal(closed, 1)
  assert.equal(page.data.closed, true)
})

test('a closed account stays signed out until the user chooses to start again', async () => {
  const storage = new Map([
    ['token:https://test', 'old-token'], ['favorite-order:https://test:user-1', ['old-project']],
    ['reminder-checkbox:https://test:user-1:old-project', true], ['favorite-order:https://test:user-2', ['other-project']]
  ])
  const routes = [], calls = [], clearedDrafts = [], nextTicks = []
  const accountRoute = 'pages-account/account-privacy/account-privacy'
  let currentRoute = accountRoute
  const runtime = {
    getCurrentPages: () => [{ route: currentRoute }],
    wx: {
      nextTick: callback => nextTicks.push(callback),
      getStorageSync: key => storage.get(key), setStorageSync: (key, value) => storage.set(key, value),
      getStorageInfoSync: () => ({ keys: [...storage.keys()] }), removeStorageSync: key => storage.delete(key),
      reLaunch: ({ url, complete }) => {
        routes.push(url)
        currentRoute = url.slice(1)
        complete?.()
      }
    },
    require: name => {
      if (name === './config') return { API_BASE: 'https://test', DEV_LOGIN: true }
      if (name.endsWith('/tab-gestures')) return require('../miniprogram/utils/tab-gestures')
      if (name.endsWith('/checkin-reminders')) return require('../miniprogram/services/checkin-reminders')
      if (name.endsWith('/note-drafts')) return { clearAccountNoteDrafts: userId => clearedDrafts.push(userId) }
      return { request: async endpoint => { calls.push(endpoint); return { token: 'new-token', user: { id: 'new-user' } } } }
    }
  }
  const app = loadDefinition('app.js', runtime)
  assert.equal(app.globalData.user, null)
  app.finishAccountDeletion('user-1')
  assert.deepEqual(clearedDrafts, ['user-1'])
  assert.equal(storage.has('token:https://test'), false)
  assert.equal(storage.has('favorite-order:https://test:user-1'), false)
  assert.equal(storage.has('reminder-checkbox:https://test:user-1:old-project'), false)
  assert.equal(storage.has('favorite-order:https://test:user-2'), true)
  assert.equal(storage.get('account-closed:https://test'), true)
  await assert.rejects(app.ensureLogin(), { code: 'ACCOUNT_CLOSED' })
  assert.deepEqual(routes, ['/' + accountRoute])

  const reopened = loadDefinition('app.js', runtime)
  assert.equal(reopened.globalData.token, '')
  for (const entry of ['pages/spider-track-preview/index', 'pages/profile/profile', accountRoute]) {
    currentRoute = entry
    reopened.onShow()
    nextTicks.shift()()
  }
  assert.deepEqual(routes, Array(3).fill('/' + accountRoute))
  await assert.rejects(reopened.ensureLogin(), { code: 'ACCOUNT_CLOSED' })
  assert.deepEqual(calls, [])

  await reopened.startNewAccount()
  assert.equal(storage.has('account-closed:https://test'), false)
  await reopened.ensureLogin()
  assert.deepEqual(calls, ['/auth/dev'])
  assert.equal(reopened.globalData.user.id, 'new-user')
})

test('a fresh device detects a server-side closure and requests restart only after a tap', async () => {
  const storage = new Map()
  const requests = [], routes = []
  const accountRoute = '/pages-account/account-privacy/account-privacy'
  const app = loadDefinition('app.js', {
    getCurrentPages: () => [],
    wx: {
      login: ({ success }) => success({ code: 'wechat-code' }),
      getStorageSync: key => storage.get(key), setStorageSync: (key, value) => storage.set(key, value),
      removeStorageSync: key => storage.delete(key),
      reLaunch: ({ url, complete }) => { routes.push(url); complete?.() }
    },
    require: name => {
      if (name === './config') return { API_BASE: 'https://test', DEV_LOGIN: false }
      if (name.endsWith('/tab-gestures')) return require('../miniprogram/utils/tab-gestures')
      if (name.endsWith('/checkin-reminders')) return { clearCheckinReminders() {} }
      if (name.endsWith('/note-drafts')) return { clearAccountNoteDrafts() {} }
      return { request: async (endpoint, method, body) => {
        assert.equal(endpoint, '/auth/wechat')
        requests.push({ ...body })
        if (requests.length === 1) throw Object.assign(new Error('账号已注销'), { code: 'ACCOUNT_CLOSED' })
        if (requests.length === 2) throw new Error('连接失败')
        return { token: 'new-token', user: { id: 'new-user' } }
      } }
    }
  })
  await assert.rejects(app.ensureLogin(), { code: 'ACCOUNT_CLOSED' })
  assert.equal(storage.get('account-closed:https://test'), true)
  assert.deepEqual(routes, [accountRoute])
  await assert.rejects(app.startNewAccount(), { message: '连接失败' })
  assert.equal(app.accountClosed, true)
  await app.startNewAccount()
  assert.deepEqual(requests, [
    { code: 'wechat-code' }, { code: 'wechat-code', start_again: true }, { code: 'wechat-code', start_again: true }
  ])
  assert.equal(storage.has('account-closed:https://test'), false)
  assert.equal(storage.get('token:https://test'), 'new-token')
})
