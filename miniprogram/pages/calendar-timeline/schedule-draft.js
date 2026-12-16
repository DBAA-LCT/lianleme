// 作者：DBAA-LCT｜日程草稿校验与首次出现日期推导
const { buildSchedule } = require('../../models/schedule-form')
const { scheduleModes, isPlannedOn } = require('../../models/schedule')
const { planTimePayload } = require('../../models/plan-item')
const { lastDate, offsetDate } = require('./layout')

const repeatModes = scheduleModes.filter(mode => mode.id !== 'once')
const projectTime = draft => planTimePayload(draft.timeMode, draft.start, draft.end, draft.deadline)

function prepareArrangement(draft) {
  const existing = draft.source === 'existing'
  const selected = draft.existingChoices?.[draft.existingIndex]
  if (existing && !selected?.id) return { error: '请选择待办' }
  const onlyToday = draft.onlyToday || (existing && selected.singleDayProject)
  const title = (draft.title || '').trim().replace(/了么$/, '').trim()
  if (!existing && !title) return { error: '请输入待办名称' }
  const time = projectTime(draft)
  if (!time) {
    return { error: '结束时间需晚于开始时间' }
  }
  let schedule
  let anchor = draft.date
  if (!onlyToday) {
    const mode = repeatModes[draft.repeatIndex]
    if (!mode) return { error: '请选择重复周期' }
    const result = buildSchedule(mode.id, draft)
    if (result.error) return result
    schedule = result.schedule
    if (schedule.mode === 'cycle' && anchor < draft.cycleStart) anchor = draft.cycleStart
    while (anchor < lastDate && !isPlannedOn({ schedule }, anchor)) anchor = offsetDate(anchor, 1)
  }
  return { existing, selected, onlyToday, title, time, schedule, anchor }
}

module.exports = { repeatModes, projectTime, prepareArrangement }
