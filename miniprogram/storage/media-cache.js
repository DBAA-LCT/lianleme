// 作者：DBAA-LCT｜媒体缓存逻辑
const { defaultAvatarFor } = require('../utils/avatar')

function readyPath(cache, url) {
  const path = cache.get(url)
  return typeof path === 'string' ? path : ''
}

function cachedDownload(cache, url, download) {
  if (!cache.has(url)) {
    cache.set(
      url,
      download(url)
        .then(path => {
          cache.set(url, path)
          return path
        })
        .catch(error => {
          cache.delete(url)
          throw error
        })
    )
  }
  return Promise.resolve(cache.get(url))
}

function listedAvatar(person, media) {
  const url = person.avatar_url || ''
  if (url.startsWith('/images/files/'))
    return readyPath(media.thumbnails, url) || defaultAvatarFor(person)
  return url || person.avatar || defaultAvatarFor(person)
}

function observeVisibleMedia(page, selector, count, load, scrollContainer) {
  if (!count) return
  if (typeof wx === 'undefined' || !wx.createIntersectionObserver) {
    for (let index = 0; index < count; index++) load(index)
    return
  }
  const observer = wx.createIntersectionObserver(page, { observeAll: true })
  const margin = { top: 120, bottom: 160 }
  if (scrollContainer) observer.relativeTo(scrollContainer, margin)
  else observer.relativeToViewport(margin)
  const started = new Set()
  observer.observe(selector, result => {
    const index = Number(result.dataset?.index)
    if (
      result.intersectionRatio > 0 &&
      Number.isInteger(index) &&
      index >= 0 &&
      index < count &&
      !started.has(index)
    ) {
      started.add(index)
      load(index)
    }
  })
  return observer
}

module.exports = { cachedDownload, readyPath, listedAvatar, observeVisibleMedia }
