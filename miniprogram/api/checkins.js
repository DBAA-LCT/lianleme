// 作者：DBAA-LCT｜打卡记录、动态与回应接口
const api = require('./request')
const { projectPath } = require('./project-paths')

const checkinPath = id => '/checkins/' + encodeURIComponent(id)
const postPath = id => checkinPath(id) + '/post'

const getMonthlyRecords = month => api.request('/me/checkins?month=' + encodeURIComponent(month))
const getDayRecords = day => api.request('/me/checkins/day?day=' + encodeURIComponent(day))
const submitCheckin = (body, skipped = false) =>
  api.request(skipped ? '/checkins/skip' : '/checkins', 'POST', body)
const deleteCheckin = id => api.request(checkinPath(id), 'DELETE')

// 删除动态只清除随笔和照片，撤销打卡才删除整条记录。
const getPost = id => api.request(postPath(id))
const deletePost = id => api.request(postPath(id), 'DELETE')

function getProjectPosts(projectId, day, { mine = false, includeTopicNotes = false } = {}) {
  const path = projectPath(projectId, '/checkins?day=') + encodeURIComponent(day)
  if (mine) return api.request(path + '&mine=true')
  return api.request(
    path + '&include_deleted_posts=true' + (includeTopicNotes ? '&include_topic_notes=true' : '')
  )
}

function setReaction(id, emoji) {
  const path = checkinPath(id) + '/reaction'
  return emoji ? api.request(path, 'PUT', { emoji }) : api.request(path, 'DELETE')
}

module.exports = {
  checkinPath,
  getMonthlyRecords,
  getDayRecords,
  submitCheckin,
  deleteCheckin,
  getProjectPosts,
  getPost,
  deletePost,
  setReaction
}
