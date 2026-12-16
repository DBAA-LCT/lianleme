// 作者：DBAA-LCT｜公共资源逻辑
const { API_BASE } = require('../config')

const publicAssetBase = API_BASE + '/static/miniprogram/'

function publicAsset(path) {
  return publicAssetBase + path
}

function downloadPublicAsset(url) {
  if (!url.startsWith(publicAssetBase)) return Promise.resolve(url)
  return require('../api/request').downloadImage(url.slice(API_BASE.length), false)
}

module.exports = { publicAsset, downloadPublicAsset }
