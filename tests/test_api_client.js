// 作者：DBAA-LCT｜接口客户端回归测试
const assert = require('node:assert/strict')
const test = require('node:test')
const config = require('../miniprogram/config')
const api = require('../miniprogram/api/request')

test('storage errors cannot leave a 401 request pending', async () => {
  const app = {
    sessionVersion: 1,
    globalData: { token: 'old' },
    async ensureLogin() {
      this.globalData.token = 'new'
    }
  }
  global.getApp = () => app
  global.wx = {
    request({ success, header }) {
      queueMicrotask(() =>
        success(
          header.Authorization === 'Bearer old'
            ? { statusCode: 401 }
            : { statusCode: 200, data: 'done' }
        )
      )
    },
    removeStorageSync() {
      throw new Error('storage unavailable')
    }
  }
  assert.equal(await api.request('/me'), 'done')
})

test('an expired write or upload must never be replayed under a different session', async () => {
  for (const send of [() => api.request('/checkins', 'POST', {}), () => api.upload('/photo')]) {
    const app = {
      sessionVersion: 1,
      globalData: { token: 'old' },
      async ensureLogin() {
        this.sessionVersion++
        this.globalData.token = 'another-user'
      }
    }
    let calls = 0
    const handle = ({ success }) => {
      calls++
      success({ statusCode: 401, data: '{}' })
    }
    global.getApp = () => app
    global.wx = { request: handle, uploadFile: handle, removeStorageSync() {} }
    await assert.rejects(send(), /登录已失效/)
    assert.equal(calls, 1)
  }
})

test('an expired token triggers a fresh login and retries a write once', async () => {
  const calls = []
  const removedKeys = []
  const app = {
    globalData: { token: 'expired', user: { id: 'old-user' } },
    ensureLogin() {
      this.globalData.token = 'fresh'
      return Promise.resolve()
    }
  }
  global.getApp = () => app
  global.wx = {
    request(options) {
      calls.push(options)
      queueMicrotask(() =>
        options.success(
          calls.length === 1
            ? { statusCode: 401, data: { detail: '登录已失效' } }
            : { statusCode: 201, data: { id: 'created' } }
        )
      )
    },
    removeStorageSync(key) {
      removedKeys.push(key)
    }
  }

  const result = await api.request('/projects', 'POST', { title: '练' })
  assert.deepEqual(result, { id: 'created' })
  assert.equal(calls.length, 2)
  assert.equal(calls[1].header.Authorization, 'Bearer fresh')
  assert.deepEqual(removedKeys, ['token:' + config.API_BASE])
})

test('a rejected WeChat domain names the setting that must be configured', async () => {
  global.getApp = () => ({ globalData: { token: '' } })
  global.wx = {
    request(options) {
      options.fail({ errMsg: 'request:fail url not in domain list' })
    }
  }
  await assert.rejects(api.request('/projects'), /request 合法域名/)
})

test('thumbnail and original use separate URLs with the same image authorization', async () => {
  const urls = []
  global.getApp = () => ({ globalData: { token: 'photo-session' } })
  global.wx = {
    downloadFile(options) {
      assert.equal(options.header.Authorization, 'Bearer photo-session')
      urls.push(options.url)
      options.success({ statusCode: 200, tempFilePath: '/tmp/image-' + urls.length })
    }
  }
  const photo = '/images/files/scene.jpg'
  assert.equal(await api.downloadThumbnail(photo), '/tmp/image-1')
  assert.equal(await api.downloadImage(photo), '/tmp/image-2')
  assert.deepEqual(urls, [config.API_BASE + photo + '?thumbnail=true', config.API_BASE + photo])
})

test('a photo upload refreshes an expired session and retries the same file once', async () => {
  const calls = []
  let logins = 0
  const app = {
    globalData: { token: 'expired' },
    async ensureLogin() {
      logins++
      this.globalData.token = 'fresh'
    }
  }
  global.getApp = () => app
  global.wx = {
    removeStorageSync() {},
    uploadFile(options) {
      calls.push([options.filePath, options.header.Authorization])
      options.success(
        options.header.Authorization === 'Bearer fresh'
          ? { statusCode: 201, data: '{"url":"/images/files/photo.png"}' }
          : { statusCode: 401, data: '{"detail":"登录已失效"}' }
      )
    }
  }
  assert.equal(await api.upload('/tmp/photo.png'), '/images/files/photo.png')
  assert.deepEqual(calls, [
    ['/tmp/photo.png', 'Bearer expired'],
    ['/tmp/photo.png', 'Bearer fresh']
  ])
  assert.equal(logins, 1)

  let rejectedAttempts = 0
  wx.uploadFile = options => {
    rejectedAttempts++
    options.success({ statusCode: 401, data: '{}' })
  }
  await assert.rejects(api.upload('/tmp/photo.png'), /图片上传失败/)
  assert.equal(rejectedAttempts, 2)
  assert.equal(logins, 2)
})
