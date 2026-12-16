// 作者：DBAA-LCT｜打卡提醒逻辑
const config = require('../config')
const { dateKey, timeText } = require('../utils/reminders')

function createCheckinReminders(api, options = {}) {
  const platform = options.platform || (() => (typeof wx === 'undefined' ? null : wx))
  const now = options.now || Date.now
  let settings = null,
    offset = 0
  const queues = new Map(),
    sending = new Set(),
    drafts = new Map()
  const keyFor = user => `checkin-reminder-outbox:${config.API_BASE}:${user}`
  const draftKey = (user, projectId) =>
    `checkin-reminder-time:${config.API_BASE}:${user}:${projectId}`
  function draftTime(user, projectId) {
    if (!user) return ''
    const key = draftKey(user, projectId)
    if (!drafts.has(key)) {
      let stored
      try {
        stored = platform().getStorageSync(key)
      } catch (_) {}
      drafts.set(key, typeof stored === 'string' ? stored : '')
    }
    return drafts.get(key)
  }
  function stageTime(projectId, user, time) {
    const key = draftKey(user, projectId)
    drafts.set(key, time)
    try {
      platform().setStorageSync(key, time)
    } catch (_) {}
  }
  function queue(key) {
    if (!queues.has(key)) {
      let stored
      try {
        stored = platform().getStorageSync(key)
      } catch (_) {}
      queues.set(
        key,
        Array.isArray(stored)
          ? stored.filter(
              row => row && typeof row.checkin_id === 'string' && typeof row.project_id === 'string'
            )
          : []
      )
    }
    return queues.get(key)
  }
  function write(key, rows) {
    queues.set(key, rows)
    try {
      platform().setStorageSync(key, rows)
    } catch (_) {}
  }
  function configure(value) {
    if (!value || !value.user_id || !value.template_id || !value.projects) {
      settings = null
      return
    }
    settings = {
      ...value,
      projects: Object.fromEntries(
        Object.entries(value.projects).map(([id, project]) => [
          id,
          { ...project, pending_dates: [...(project.pending_dates || [])] }
        ])
      )
    }
    const instant = new Date(value.server_time).getTime()
    offset = Number.isFinite(instant) ? instant - now() : 0
    queue(keyFor(settings.user_id))
  }
  function cardState(projectId, user = settings?.user_id) {
    const serverNow = now() + offset
    const today = dateKey(serverNow)
    const tomorrow = dateKey(serverNow + 86400000)
    const project = settings && settings.projects[projectId]
    const bookings = project?.pending || []
    const due = bookings.find(
      row => row.date === today && Date.parse(row.scheduled_at) <= serverNow
    )
    const scheduled = bookings
      .filter(row => Date.parse(row.scheduled_at) > serverNow)
      .sort((left, right) => Date.parse(left.scheduled_at) - Date.parse(right.scheduled_at))
    const pending = scheduled.find(row => row.date === tomorrow)
    const next = scheduled[0]
    const nextDay =
      next &&
      (next.date === today
        ? '今天'
        : next.date === tomorrow
          ? '明天'
          : next.date.slice(5).replace('-', '月') + '日')
    return {
      reminderReady: !!(settings && settings.enabled),
      reminderChecked: !!(project && project.enabled),
      reminderId: (pending && pending.id) || '',
      reminderAt: pending ? timeText(pending.scheduled_at) : '',
      reminderCount: scheduled.length,
      reminderDue: due ? (due.status === 'sending' ? '正在发送' : '等待发送确认') : '',
      reminderRefreshAt: due ? now() + 30000 : next ? Date.parse(next.scheduled_at) - offset : 0,
      reminderNext: next ? nextDay + ' ' + timeText(next.scheduled_at) : '',
      reminderTime:
        draftTime(user, projectId) ||
        project?.time ||
        (pending ? timeText(pending.scheduled_at) : ''),
      reminderTemplate: (settings && settings.template_id) || '',
      reminderUser: (settings && settings.user_id) || ''
    }
  }
  function updateTime(projectId, userId, time, reminder) {
    const project = settings && settings.user_id === userId && settings.projects[projectId]
    if (!project) return
    project.time = time
    if (draftTime(userId, projectId)) stageTime(projectId, userId, '')
    const key = keyFor(userId)
    const rows = queue(key)
    if (rows.some(row => row.project_id === projectId && row.time)) {
      write(
        key,
        rows.map(row =>
          row.project_id === projectId && row.time
            ? { checkin_id: row.checkin_id, project_id: row.project_id }
            : row
        )
      )
    }
    if (reminder) rememberBooking(project, reminder)
  }
  function rememberBooking(project, reminder) {
    const date = dateKey(reminder.scheduled_at)
    project.pending_dates = [...new Set([...project.pending_dates, date])]
    project.pending = [
      ...(project.pending || []).filter(row => row.date !== date),
      { ...reminder, date }
    ]
  }
  function updateChoice(projectId, enabled, reminder) {
    if (!settings) return
    const project =
      settings.projects[projectId] ||
      (settings.projects[projectId] = { pending_dates: [], pending: [] })
    project.enabled = enabled
    if (!enabled) {
      project.pending = []
      project.pending_dates = []
      const key = keyFor(settings.user_id)
      write(
        key,
        queue(key).filter(item => item.project_id !== projectId)
      )
    } else if (
      reminder &&
      reminder.scheduled_at &&
      ['pending', 'sending'].includes(reminder.status)
    ) {
      rememberBooking(project, reminder)
    }
  }
  function begin(projectId) {
    const wxApi = platform()
    const project = settings && settings.projects[projectId]
    if (
      !settings ||
      !settings.enabled ||
      !project ||
      !project.enabled ||
      !wxApi ||
      typeof wxApi.requestSubscribeMessage !== 'function'
    )
      return null
    const tomorrow = dateKey(new Date(now() + offset + 86400000))
    const ticket = { projectId, userId: settings.user_id, key: keyFor(settings.user_id) }
    ticket.time = draftTime(ticket.userId, projectId)
    if (project.pending_dates.includes(tomorrow)) {
      // 已有预约仍然有效，复用已获授权，避免重复申请。
      ticket.grant = Promise.resolve(true)
      return ticket
    }
    ticket.grant = new Promise(resolve => {
      // 订阅请求必须由用户点击触发。即使选择了总是允许，
      // 也只会跳过弹窗，每次发送仍需申请额度。
      try {
        const templateId = settings.template_id
        wxApi.requestSubscribeMessage({
          tmplIds: [templateId],
          success: result => resolve(result[templateId] === 'accept'),
          fail: () => resolve(false)
        })
      } catch (_) {
        resolve(false)
      }
    })
    return ticket
  }
  async function saveOne(key, item) {
    const job = key + ':' + item.checkin_id
    if (sending.has(job)) return { status: 'saving' }
    if (!settings || key !== keyFor(settings.user_id)) return { status: 'other-account' }
    sending.add(job)
    try {
      const body = { checkin_id: item.checkin_id }
      if (item.time) body.time = item.time
      const row = await api.request('/me/reminders/after-checkin', 'POST', body)
      if (!settings || key !== keyFor(settings.user_id)) return { status: 'other-account' }
      write(
        key,
        queue(key).filter(entry => entry.checkin_id !== item.checkin_id)
      )
      if (['pending', 'sending'].includes(row.status)) {
        const project = settings.projects[item.project_id]
        if (project?.enabled) {
          rememberBooking(project, row)
          if (item.time && timeText(row.scheduled_at) === item.time) {
            project.time = item.time
            if (draftTime(settings.user_id, item.project_id) === item.time) {
              stageTime(item.project_id, settings.user_id, '')
            }
          }
        }
      }
      return { status: 'saved', reminder: row }
    } catch (error) {
      if (!settings || key !== keyFor(settings.user_id)) return { status: 'other-account' }
      if ([404, 409, 422].includes(error.statusCode)) {
        write(
          key,
          queue(key).filter(entry => entry.checkin_id !== item.checkin_id)
        )
        return { status: 'expired' }
      }
      return { status: 'pending', error }
    } finally {
      sending.delete(job)
    }
  }
  async function afterCheckin(ticket, checkin) {
    if (
      !ticket ||
      !checkin ||
      !checkin.id ||
      checkin.project_id !== ticket.projectId ||
      !checkin.user ||
      checkin.user.id !== ticket.userId
    )
      return { status: 'skipped' }
    if (!(await ticket.grant)) return { status: 'declined' }
    if (!settings || settings.user_id !== ticket.userId) return { status: 'other-account' }
    if (!settings.projects[ticket.projectId] || !settings.projects[ticket.projectId].enabled)
      return { status: 'cancelled' }
    const rows = queue(ticket.key)
    const item = { checkin_id: checkin.id, project_id: ticket.projectId }
    if (ticket.time) item.time = ticket.time
    if (!rows.some(row => row.checkin_id === item.checkin_id)) write(ticket.key, [...rows, item])
    return saveOne(ticket.key, item)
  }
  async function retry() {
    if (!settings || !settings.enabled) return
    const key = keyFor(settings.user_id)
    for (const item of [...queue(key)]) await saveOne(key, item)
  }
  return { configure, begin, afterCheckin, retry, cardState, updateChoice, updateTime, stageTime }
}

const appReminders = new WeakMap()

function checkinRemindersFor(app, api) {
  if (!appReminders.has(app)) appReminders.set(app, createCheckinReminders(api))
  return appReminders.get(app)
}

function clearCheckinReminders(app) {
  appReminders.get(app)?.configure(null)
  appReminders.delete(app)
}

module.exports = { createCheckinReminders, checkinRemindersFor, clearCheckinReminders }
