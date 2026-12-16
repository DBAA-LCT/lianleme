// 作者：DBAA-LCT｜打卡资格、请求参数与今日记录合并规则
function prepareCheckin(project, detail, requestDate) {
  if (!project || project.unplannedToday) return null
  const repeat = detail?.repeat === true
  if (repeat && (project.isGuide || !project.checked_today || project.my_checkin?.skipped))
    return null
  if (!repeat && project.checked_today) return null

  const skipped = detail?.skipped === true
  const body = { project_id: project.id }
  if (!skipped && detail?.durationSeconds) {
    body.duration_seconds = detail.durationSeconds
    body.timed_date = detail.timedDate || requestDate
    body.timed_ended_at = detail.timedEndedAt
  }
  if (skipped && detail.skipReason) body.skip_reason = detail.skipReason
  if (repeat) body.repeat_date = detail.timedDate || requestDate
  return { project, requestDate, repeat, skipped, body }
}

// 旧版响应可能不含 local_date，仍须校验请求日期和页面当前日期。
function belongsToToday(requestDate, savedDate, pageDate, today) {
  return (
    requestDate === today &&
    (!savedDate || savedDate === today) &&
    (!pageDate || pageDate === today)
  )
}

// 首次打卡的冲突可用刷新后的记录确认。重复打卡不能把上一条记录当作本次成功。
function matchesFirstCheckin({ repeat, requestDate, skipped, body }, saved) {
  return (
    !repeat &&
    saved?.local_date === requestDate &&
    !!saved.skipped === skipped &&
    (!body.duration_seconds || saved.duration_seconds === body.duration_seconds)
  )
}

function completionPatch(project, record) {
  const users = [...(project.today_users || [])]
  if (record.user && !users.some(user => user.id === record.user.id)) users.push(record.user)
  const previous = project.my_checkins || (project.my_checkin ? [project.my_checkin] : [])
  return {
    checked_today: true,
    my_checkin: record,
    my_checkins: [record, ...previous.filter(item => item.id !== record.id)],
    today_users: users
  }
}

module.exports = { prepareCheckin, belongsToToday, matchesFirstCheckin, completionPatch }
