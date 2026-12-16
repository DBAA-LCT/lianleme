// 作者：DBAA-LCT｜随笔草稿逻辑
const { API_BASE } = require('../config')

// 同一设备可能切换账号或服务环境，草稿键要同时隔离这两个维度。
const scopePrefix = userId => 'note-draft:' + API_BASE + ':' + encodeURIComponent(userId) + ':'
const draftKey = (userId, checkinId) =>
  userId && checkinId ? scopePrefix(userId) + encodeURIComponent(checkinId) : ''
const postSignature = post =>
  JSON.stringify([post.content || '', post.image_urls || [], !!post.note_private])
const draftSignature = draft =>
  JSON.stringify([
    draft.content || '',
    (draft.photos || []).map(photo => photo.url || photo.path),
    !!draft.notePrivate
  ])

function readNoteDraft(userId, checkinId) {
  const key = draftKey(userId, checkinId)
  if (!key) return null
  try {
    const draft = wx.getStorageSync(key)
    return draft?.version === 1 && typeof draft.content === 'string' && Array.isArray(draft.photos)
      ? draft
      : null
  } catch (_) {
    return null
  }
}

function removeDraftFiles(photos, keep = []) {
  const retained = new Set(keep.map(photo => photo.path))
  for (const photo of photos || []) {
    if (!photo.persisted || !photo.path || retained.has(photo.path)) continue
    try {
      wx.removeSavedFile?.({ filePath: photo.path, fail() {} })
    } catch (_) {}
  }
}

function writeNoteDraft(userId, checkinId, draft) {
  const key = draftKey(userId, checkinId)
  if (!key) return false
  try {
    const previous = readNoteDraft(userId, checkinId)
    wx.setStorageSync(key, { ...draft, version: 1, savedAt: Date.now() })
    removeDraftFiles(previous?.photos, draft.photos)
    return true
  } catch (_) {
    return false
  }
}

function clearNoteDraft(userId, checkinId, keep = []) {
  const key = draftKey(userId, checkinId)
  if (!key) return
  const draft = readNoteDraft(userId, checkinId)
  try {
    wx.removeStorageSync(key)
  } catch (_) {
    return
  }
  removeDraftFiles(draft?.photos, keep)
}

function clearAccountNoteDrafts(userId) {
  if (!userId) return
  try {
    for (const key of wx.getStorageInfoSync().keys) {
      if (!key.startsWith(scopePrefix(userId))) continue
      const draft = wx.getStorageSync(key)
      wx.removeStorageSync(key)
      removeDraftFiles(draft?.photos)
    }
  } catch (_) {}
}

async function persistPhoto(photo) {
  if (photo.url || photo.persisted || !photo.path || typeof wx.saveFile !== 'function') return photo
  return new Promise(resolve => {
    try {
      wx.saveFile({
        tempFilePath: photo.path,
        success: result => resolve({ ...photo, path: result.savedFilePath, persisted: true }),
        fail: () => resolve(photo)
      })
    } catch (_) {
      resolve(photo)
    }
  })
}

async function readablePhotos(photos) {
  const fs = wx.getFileSystemManager?.()
  return Promise.all(
    photos.map(async photo => {
      if (photo.url || !fs?.access) return photo
      const exists = await new Promise(resolve =>
        fs.access({ path: photo.path, success: () => resolve(true), fail: () => resolve(false) })
      )
      return { ...photo, missing: !exists }
    })
  )
}

module.exports = {
  draftKey,
  postSignature,
  draftSignature,
  readNoteDraft,
  writeNoteDraft,
  clearNoteDraft,
  clearAccountNoteDrafts,
  removeDraftFiles,
  persistPhoto,
  readablePhotos
}
