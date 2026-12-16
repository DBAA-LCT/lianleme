// 作者：DBAA-LCT｜周期排程逻辑
const projectApi = require('./project-paths')
const api = require('./request')
const config = require('../config')

const projectsPath = '/me/plan/projects'
const eventsPath = '/me/plan/events'
const durationGoalsPath = '/me/plan/duration-goals'
let pendingSave = Promise.resolve()
const legacyEventImports = new Map()

function requestPlan(path, method, data) {
  return api.request(path, method, data, true, true, config.PLAN_API_BASE)
}

function getPlanDurationGoals() {
  return requestPlan(durationGoalsPath)
}

function savePlanDurationGoal(id, data) {
  return requestPlan(durationGoalsPath + '/' + encodeURIComponent(id), 'PUT', data)
}

function removePlanDurationGoal(id) {
  return requestPlan(durationGoalsPath + '/' + encodeURIComponent(id), 'DELETE')
}

async function getPlanProjects({ includeExpired = false, includeMissed = false } = {}) {
  await pendingSave
  if (includeMissed) return requestPlan(projectsPath + '?include_expired=true&include_missed=true')
  return requestPlan(includeExpired ? projectsPath + '?include_expired=true' : projectsPath)
}

function queuePlanSave(write) {
  // 将异常返回给发起者，同时让后续排程写入能在本次失败后继续执行。
  const app = getApp()
  const version = app.sessionVersion
  const save = pendingSave.then(() => {
    if (version !== app.sessionVersion) throw new Error('登录已失效')
    return write()
  })
  pendingSave = save.catch(() => {})
  return save
}

function updatePlanProject(id, suffix, data, method = 'PUT') {
  return queuePlanSave(() =>
    requestPlan(projectsPath + '/' + encodeURIComponent(id) + suffix, method, data)
  )
}

function syncLegacyEvents(userId) {
  const key = `calendar-events:${config.API_BASE}:${userId}`
  const pending = legacyEventImports.get(key)
  if (pending) return pending
  const events = wx.getStorageSync?.(key)
  if (!Array.isArray(events) || !events.length) return
  const app = getApp()
  const version = app.sessionVersion
  const importing = queuePlanSave(async () => {
    for (let offset = 0; offset < events.length; offset += 100) {
      if (version !== app.sessionVersion) throw new Error('登录已失效')
      await requestPlan(eventsPath + '/import', 'POST', {
        events: events.slice(offset, offset + 100)
      })
    }
    if (version === app.sessionVersion) {
      try {
        wx.removeStorageSync(key)
      } catch (_) {} // Re-importing IDs is safe.
    }
  })
    .catch(error => {
      error.legacyEvents = events
      throw error
    })
    .finally(() => legacyEventImports.delete(key))
  legacyEventImports.set(key, importing)
  return importing
}

async function getPlanEvents(userId, start, end) {
  const app = getApp()
  const version = app.sessionVersion
  await syncLegacyEvents(userId)
  await pendingSave
  if (version !== app.sessionVersion) throw new Error('登录已失效')
  return requestPlan(
    `${eventsPath}?start=${encodeURIComponent(start)}&end=${encodeURIComponent(end)}`
  )
}

function writePlanEvent(id, method, data) {
  return queuePlanSave(() => requestPlan(eventsPath + '/' + encodeURIComponent(id), method, data))
}

const savePlanEvent = ({ id, ...body }) => writePlanEvent(id, 'PUT', body)
const removePlanEvent = id => writePlanEvent(id, 'DELETE')

const createCalendarProject = ({ title, emoji, color, time, schedule, todayOnly }) => {
  return queuePlanSave(() => {
    const project = { title, emoji, color, plan_time: time }
    return todayOnly
      ? requestPlan(projectsPath + '/today', 'POST', { ...project, today_only: todayOnly })
      : requestPlan(projectApi.collection, 'POST', {
          ...project,
          visibility: 'friends',
          plan_schedule: schedule
        })
  })
}
function editSchedule(id, schedule, time, dayDate) {
  const data = { schedule, time }
  if (dayDate) data.day_date = dayDate
  return updatePlanProject(id, '/schedule/edit', data)
}

const setPlanSchedule = (id, schedule) => updatePlanProject(id, '/schedule', schedule)
const setPlanScheduleTime = (id, time) => updatePlanProject(id, '/schedule/time', time, 'PATCH')
const arrangePlanProject = (id, date, time, schedule) =>
  updatePlanProject(id, '/arrangement', { date, time, schedule })
const removePlanArrangement = (id, date) =>
  updatePlanProject(id, '/arrangement/' + encodeURIComponent(date), undefined, 'DELETE')
const includePlanToday = id => updatePlanProject(id, '/include-today')
const excludePlanToday = id => updatePlanProject(id, '/exclude-today')
const skipPlanToday = id => updatePlanProject(id, '/skip-today', undefined, 'POST')
const getPlanCheckins = month => requestPlan('/me/checkins?month=' + encodeURIComponent(month))
const importProjectUid = credential =>
  requestPlan(projectsPath + '/import-uid', 'POST', { credential })
const removePlanProject = (id, action) =>
  requestPlan(projectsPath + '/' + encodeURIComponent(id) + '?action=' + action, 'DELETE')

module.exports = {
  editSchedule,
  getPlanProjects,
  getPlanCheckins,
  importProjectUid,
  removePlanProject,
  setPlanSchedule,
  setPlanScheduleTime,
  getPlanDurationGoals,
  savePlanDurationGoal,
  removePlanDurationGoal,
  includePlanToday,
  excludePlanToday,
  skipPlanToday,
  getPlanEvents,
  savePlanEvent,
  removePlanEvent,
  createCalendarProject,
  arrangePlanProject,
  removePlanArrangement
}
