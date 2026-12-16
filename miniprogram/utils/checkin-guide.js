// 作者：DBAA-LCT｜打卡引导逻辑
const { API_BASE } = require('../config')
const { beijingTodayKey, beijingTimeText } = require('./habit-calendar')
const { defaultAvatarFor } = require('./avatar')
const { removeDraftFiles, clearNoteDraft } = require('../storage/note-drafts')
const { defaultSkipReason } = require('./skip-reason')

const guideProject = { id: 'checkin-guide', title: '打卡了么', emoji: '📝', color: '#D8CDE4', isGuide: true }
const checkinId = 'checkin-guide-record'
const examples = [
  { id: 'guide-xiaolian', nickname: '小练 · 示例', time: '08:15', content: '今天先从一件小事开始：读了十分钟书。' },
  { id: 'guide-anan', nickname: '阿安 · 示例', time: '08:30', content: '出门散了个步。记下来，明天再继续。' }
]

function storageKey(userId) { return 'checkin-guide:' + API_BASE + ':' + userId }

function readCheckinGuide(userId, today = beijingTodayKey()) {
  if (!userId) return null
  let progress
  try { progress = wx.getStorageSync(storageKey(userId)) } catch (_) {}
  if (!['added', 'checked', 'viewed', 'complete', 'exited'].includes(progress?.stage)) {
    return { stage: 'available', date: today }
  }
  if (progress.stage === 'exited') return null
  const stage = progress.stage === 'complete' ? 'viewed' : progress.stage
  if (progress.date === today) {
    const record = progress.record || (progress.checkedAt ? { id: checkinId, created_at: progress.checkedAt,
      local_date: today, content: '', image_urls: [], skipped: false } : null)
    return { ...progress, stage, record }
  }
  const next = { stage: stage === 'checked' ? 'added' : stage, date: today, likes: progress.likes,
    automatic: progress.automatic }
  try {
    saveCheckinGuide(userId, next)
    removeDraftFiles(progress.record?.photos)
    clearNoteDraft(userId, checkinId)
  } catch (_) {}
  return next
}

function saveCheckinGuide(userId, progress) {
  wx.setStorageSync(storageKey(userId), progress)
  return progress
}

function guideCard(progress, user) {
  const record = progress.record
  const participants = examples.map(({ id, nickname }) => ({ id, nickname, avatar: defaultAvatarFor({ id }) }))
  if (record && !record.skipped) participants.push({ id: user.id, nickname: user.nickname || '你', avatar: defaultAvatarFor(user) })
  return { ...guideProject, checked_today: !!record, visibleUsers: participants, today_users: participants,
    my_checkin: record, favorite: true, reminderReady: true, reminderChecked: !!progress.reminder,
    reminderUser: user.id }
}

function guidePosts(progress, user) {
  const posts = examples.map(({ id, nickname, time, content }) => ({ id, user: { id, nickname },
    avatar: defaultAvatarFor({ id }), timeText: time, content, image_urls: [], previewImages: [],
    guideUserId: user.id, ...guideReaction(progress.likes?.[id]) }))
  const record = progress.record
  if (record && !record.post_deleted && (record.skipped || record.content || record.photos?.length)) {
    posts.push({ ...record, user, avatar: defaultAvatarFor(user), timeText: beijingTimeText(record.created_at),
      skip_reason: record.skipped ? record.skip_reason || defaultSkipReason(guideProject.title) : undefined,
      previewImages: (record.photos || []).map(photo => photo.path), isTodayMine: true })
  }
  return posts
}

function guideReaction(value) {
  const emoji = value === true ? 'heart' : value
  return { my_reaction: emoji || null, reaction_counts: emoji ? { [emoji]: 1 } : {} }
}

function saveGuideReaction(userId, postId, emoji) {
  const progress = readCheckinGuide(userId)
  if (!progress || progress.stage === 'available' || !examples.some(post => post.id === postId)) {
    throw new Error('这条示例随笔已不可用')
  }
  saveCheckinGuide(userId, { ...progress, likes: { ...progress.likes, [postId]: emoji } })
  return guideReaction(emoji)
}

function clearGuideRecord(userId, progress, stage) {
  const next = saveCheckinGuide(userId, stage === 'exited' ? { stage, date: progress.date }
    : { ...progress, stage, record: null, checkedAt: null, reminder: false })
  removeDraftFiles(progress.record?.photos)
  clearNoteDraft(userId, checkinId)
  return next
}

module.exports = { guideProject, checkinId, readCheckinGuide, saveCheckinGuide, clearGuideRecord,
  guideCard, guidePosts, saveGuideReaction }
