// 作者：DBAA-LCT｜接口请求逻辑
const config = require('../config')

function networkError(error, kind) {
  const message = String((error && error.errMsg) || '')
  if (/url not in domain list|not in.*domain/i.test(message)) {
    return new Error(`请配置 ${kind} 合法域名`)
  }
  return new Error('连接不到服务，请检查网络或服务地址')
}

async function retryAfterLogin(app, token, version, retry) {
  // 并发请求可能已完成重新登录，只清除本次请求使用的旧令牌。
  if (app.globalData.token === token) {
    app.globalData.token = ''
    app.globalData.user = null
    try {
      wx.removeStorageSync('token:' + config.API_BASE)
    } catch {
      // 本次请求已清空内存令牌，重新登录会覆盖本地缓存。
    }
  }
  await app.ensureLogin()
  // 请求发出后可能已注销或切换账号，旧写入不得借用新会话。
  if (version !== app.sessionVersion) throw new Error('登录已失效')
  return retry()
}

function request(
  path,
  method = 'GET',
  data = undefined,
  authenticated = true,
  retryOnUnauthorized = true,
  apiBase = config.API_BASE,
  tokenOverride
) {
  const app = getApp()
  const token = tokenOverride || app.globalData.token
  const version = app.sessionVersion
  return new Promise((resolve, reject) =>
    wx.request({
      url: apiBase + path,
      method,
      data,
      header: authenticated && token ? { Authorization: 'Bearer ' + token } : {},
      success(res) {
        if (res.statusCode >= 200 && res.statusCode < 300) resolve(res.data)
        else if (
          res.statusCode === 401 &&
          authenticated &&
          retryOnUnauthorized &&
          version === app.sessionVersion
        ) {
          retryAfterLogin(app, token, version, () =>
            request(path, method, data, authenticated, false, apiBase)
          ).then(resolve, reject)
        } else {
          const detail = res.data?.detail
          const error = new Error(
            (typeof detail === 'string' ? detail : detail?.message) || '请求失败'
          )
          error.statusCode = res.statusCode
          if (detail?.code) error.code = detail.code
          if (detail?.deletion_token)
            error.deletionIdentity = { id: detail.user_id, token: detail.deletion_token }
          reject(error)
        }
      },
      fail(error) {
        reject(networkError(error, 'request'))
      }
    })
  )
}

function upload(path, retryOnUnauthorized = true) {
  const app = getApp()
  const token = app.globalData.token
  const version = app.sessionVersion
  return new Promise((resolve, reject) =>
    wx.uploadFile({
      url: config.API_BASE + '/images',
      filePath: path,
      name: 'file',
      header: token ? { Authorization: 'Bearer ' + token } : {},
      success(res) {
        if (res.statusCode === 401 && retryOnUnauthorized && version === app.sessionVersion) {
          retryAfterLogin(app, token, version, () => upload(path, false)).then(resolve, reject)
          return
        }
        let body = {}
        try {
          body = JSON.parse(res.data)
        } catch (e) {}
        if (res.statusCode === 201) resolve(body.url)
        else {
          const detail = body.detail
          const error = new Error(
            (typeof detail === 'string' ? detail : detail?.message) || '图片上传失败'
          )
          error.statusCode = res.statusCode
          if (detail?.code) error.code = detail.code
          reject(error)
        }
      },
      fail(error) {
        reject(networkError(error, 'uploadFile'))
      }
    })
  )
}

function downloadImage(path, authenticated = true) {
  return new Promise((resolve, reject) =>
    wx.downloadFile({
      url: config.API_BASE + path,
      header: authenticated ? { Authorization: 'Bearer ' + getApp().globalData.token } : {},
      success(res) {
        res.statusCode === 200 ? resolve(res.tempFilePath) : reject(new Error('图片加载失败'))
      },
      fail(error) {
        reject(networkError(error, 'downloadFile'))
      }
    })
  )
}

function downloadThumbnail(path) {
  return downloadImage(path + '?thumbnail=true')
}

function errorToast(error) {
  if (error.code === 'ACCOUNT_CLOSED') return
  wx.showToast({ title: error.message || '操作失败', icon: 'none' })
}
module.exports = { request, upload, downloadImage, downloadThumbnail, errorToast }
