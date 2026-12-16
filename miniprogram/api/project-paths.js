// 作者：DBAA-LCT｜集中生成待办资源路径，统一编码动态标识
const collection = '/projects'
const statistics = '/me/statistics/projects'
const joinInvite = '/project-invites/join'

function projectPath(projectId, suffix = '') {
  return collection + '/' + encodeURIComponent(projectId) + suffix
}

const favoritePath = id => projectPath(id, '/favorite')
const reminderChoicePath = id => projectPath(id, '/reminder-choice')

module.exports = {
  collection,
  statistics,
  joinInvite,
  projectPath,
  favoritePath,
  reminderChoicePath
}
