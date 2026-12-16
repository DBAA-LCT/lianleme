// 作者：DBAA-LCT｜今日动态逻辑
const projectApi = require('../api/project-paths')
const api = require('../api/request')
const { readyPath, listedAvatar } = require('../storage/media-cache')
const { beijingTodayKey, checkinTimeRange } = require('./habit-calendar')
const { chronologicalPosts } = require('./moment-order')
const { defaultSkipReason } = require('./skip-reason')

function todayMedia(page) {
  const app = getApp()
  const user = app.globalData?.user?.id
  const day = beijingTodayKey()
  const cache = page.mediaCache
  if (cache && cache.session === app.sessionVersion && cache.day === day && (!cache.user || cache.user === user)) {
    // A saved token can open a share before the profile request has returned.
    if (user) cache.user = user
    return cache
  }
  return page.mediaCache = { user, day, session: app.sessionVersion, thumbnails: new Map(), originals: new Map() }
}

function ownTodayCheckin(project, id) {
  if (!id) return
  if (project?.my_checkin?.id === id) return project.my_checkin
  return project?.my_checkins?.find(item => item.id === id)
}

function visibleNote(records) {
  return records.find(post => !post.post_deleted && (post.content?.trim() || post.image_urls?.length))
    || records.find(post => !post.post_deleted)
}

function ownTodayNote(project) {
  const records = chronologicalPosts(project?.my_checkins?.length ? project.my_checkins
    : project?.my_checkin ? [project.my_checkin] : [])
  return visibleNote(records) || records[0]
}

function topicNotePath(projectId) {
  return projectApi.projectPath(projectId, '/today-topic/my-note')
}

function topicNoteDraftKey(projectId, date) {
  return 'topic:' + projectId + ':' + date
}

async function loadTodayPosts(project, day, media, includeTopicNotes = true) {
  const posts = await api.request(projectApi.projectPath(project.id, '/checkins?day=') + day +
    '&include_deleted_posts=true' + (includeTopicNotes ? '&include_topic_notes=true' : ''))
  const byAuthor = new Map()
  const topicNotes = []
  for (const post of chronologicalPosts(posts)) {
    if (post.kind === 'topic') {
      if (includeTopicNotes) topicNotes.push(post)
      continue
    }
    const id = post.user.id || post.id
    if (!byAuthor.has(id)) byAuthor.set(id, [])
    byAuthor.get(id).push(post)
  }
  const rows = []
  for (const records of byAuthor.values()) {
    const post = visibleNote(records)
    if (!post) continue
    rows.push({ created_at: records[0].created_at, post: {
      ...post, checkinCount: records.length, timeText: checkinTimeRange(records[0]),
      isTodayMine: !!ownTodayCheckin(project, post.id)
    } })
  }
  rows.push(...topicNotes.map(post => ({ created_at: post.created_at, post: {
    ...post, timeText: checkinTimeRange(post), isTodayMine: !!post.note_revision
  } })))
  return chronologicalPosts(rows).map(({ post }) => ({ ...post, avatar: listedAvatar(post.user, media),
      thumbnailPaths: post.image_urls.map(url => readyPath(media.thumbnails, url)),
      ...(post.skipped && !post.skip_reason && !post.note_private ? { skip_reason: defaultSkipReason(project.title) } : {}) }))
}

module.exports = { todayMedia, loadTodayPosts, ownTodayCheckin, ownTodayNote, topicNotePath, topicNoteDraftKey }
