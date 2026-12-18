// 作者：DBAA-LCT｜使用手册本地练习回归测试
// 这些用例覆盖分享、组队、话题等社交能力：测试期间打开社交开关，个人模式用例见 test_personal_mode.js。
require('../miniprogram/config').SOCIAL_ENABLED = true
const test = require('node:test')
const assert = require('node:assert/strict')
const features = require('../miniprogram/pages-account/getting-started/features')
const { beijingTodayKey } = require('../miniprogram/utils/habit-calendar')

let definition
global.Page = page => { definition = page }
require('../miniprogram/pages-account/getting-started/demo')
const manual = definition
require('../miniprogram/pages-projects/plan-schedule/index')
const detail = definition
require('../miniprogram/pages-projects/create/create')
const createPage = definition

const event = (value, dataset = {}) => ({ detail: { value }, currentTarget: { dataset } })
function instance(page) {
  return { ...page, data: structuredClone(page.data), setData(patch, callback) {
    Object.assign(this.data, patch)
    callback?.()
  } }
}
function open(feature) {
  global.wx = { pageScrollTo() {}, setNavigationBarTitle() {}, navigateBack() {} }
  const page = instance(manual)
  page.onLoad({ feature })
  assert.equal(page.data.lesson.id, feature)
  return page
}

test('phone frame scales practice controls to the inner screen and refits on resize', () => {
  const page = open('reminders')
  wx.getWindowInfo = () => ({ windowWidth: 400 })
  let rect = { width: 300, height: 600 }
  page.createSelectorQuery = () => ({
    select(selector) { assert.equal(selector, '.guide-device-viewport'); return this },
    boundingClientRect(callback) { return { exec: () => callback(rect) } }
  })
  page.onReady()
  assert.deepEqual(page.data.deviceViewport, { width: 400, height: 800, scale: .75 })
  rect = { width: 260, height: 520 }
  page.onResize()
  assert.deepEqual(page.data.deviceViewport, { width: 400, height: 800, scale: .65 })
})

test('manual chapters reset cleanly and dock navigation stays inside practice', () => {
  for (const { id } of features) {
    const page = open(id)
    page.setData({ lessonComplete: true })
    page.restartLesson()
    assert.equal(page.data.guideStep, 1)
    assert.equal(page.data.lessonComplete, false)
    page.selectPracticeTab({ detail: { id: 'agenda' } })
    assert.equal(page.data.lesson.id, 'schedule')
  }
})

test('check-in, undo, skip and fast-forwarded goal use the local clock only', () => {
  const page = open('checkin')
  page.demoCheckIn()
  assert.equal(page.data.demoCards[0].checked_today, true)
  page.resetDemo()
  page.updateCheckinMode({ detail: { mode: 'skip' } })
  page.demoCheckIn({ detail: { skipped: true } })
  assert.equal(page.data.demoProjects[0].checkinState, 'skipped')
  const goal = open('goals')
  goal.startDemoTimer()
  goal.demoCheckIn()
  assert.equal(goal.data.goalProgress.percent, 33)
  assert.equal(goal.data.timing, false)
})

test('practice note keeps typed text, privacy, steps and local photos through edits', () => {
  const page = open('notes')
  page.openDemoNoteEditor()
  page.editSampleText(event('我写的随笔'))
  page.toggleSamplePrivacy()
  page.addSamplePhoto()
  page.saveSampleNote(event('我写的随笔'))
  const post = page.data.savedDemoNote
  assert.equal(post.content, '我写的随笔')
  assert.equal(post.note_private, true)
  assert.equal(post.werun_steps, 6428)
  assert.equal(post.previewImages.length, 1)
  page.closeDemoNotes()
  page.openDemoNoteEditor()
  page.removeSamplePhoto({ detail: { index: 0 } })
  page.toggleSamplePrivacy()
  page.saveSampleNote(event('再次编辑'))
  assert.equal(page.data.savedDemoNote.content, '再次编辑')
  assert.equal(page.data.savedDemoNote.note_private, false)
  assert.deepEqual(page.data.savedDemoNote.previewImages, [])
  page.restartLesson()
  assert.equal(page.data.savedDemoNote, null)
})

test('time range is editable after save and isolated by day', () => {
  const page = open('schedule')
  page.setScheduleDate(beijingTodayKey())
  page.toggleScheduleEditor()
  page.changeScheduleTime(event('19:00', { field: 'start' }))
  page.saveScheduleTime()
  assert.equal(page.data.scheduleOpen, true)
  page.changeScheduleTime(event('19:30', { field: 'end' }))
  page.saveScheduleTime()
  page.shiftScheduleDate(event('', { delta: 1 }))
  assert.equal(page.data.scheduleTime, '18:00')
  page.resetScheduleDate()
  assert.equal(page.data.scheduleTime, '19:00')
  page.toggleScheduleEditor()
  assert.equal(page.data.scheduleDraft.end, '19:30')
})

test('sample reminders and checklist selections never request a real subscription or send a message', () => {
  const page = open('reminders')
  page.toggleReminderTime()
  page.changeReminderTime(event('09:30'))
  page.addSampleSubscription()
  page.toggleReminderTime()
  page.onCardReminderUpdated({ detail: { id: page.data.demoProjectId, enabled: true } })
  assert.equal(page.data.demoCards[0].reminderChecked, true)
  assert.equal(page.data.bookedTime, '09:30')
  page.openChecklistShare()
  page.selectChecklistShare(event(['sample-water']))
  page.toggleAllChecklistProjects()
  assert.equal(page.data.checklistShare.selected.length, 2)
  page.finishChecklistShare()
  assert.equal(page.data.lessonComplete, true)
})

test('settings and statistics can be changed repeatedly without writing preferences', () => {
  const page = open('settings')
  page.openSettings()
  page.changeReduceMotion(event(true))
  page.changeAutoOpenNote(event(false))
  page.changeStatisticsView(event(1))
  assert.equal(page.data.statisticsViewIndex, 1)
  assert.equal(page.data.autoOpenNote, false)
  page.selectPracticeTab({ detail: { id: 'projectStatistics' } })
  assert.equal(page.data.statsMode, 'project')
  page.openSampleRecord()
  assert.equal(page.data.statsMode, 'date')
  assert.equal(page.data.dayCount, 1)
  page.selectStatsMode(event('', { mode: 'project' }))
  assert.equal(page.data.statsMode, 'project')
})

test('sample UID and production detail form round-trip without login, network or storage', async () => {
  const page = open('projects')
  page.openProjects()
  page.fillSampleUid()
  page.joinManagerSample()
  page.confirmDemoJoin()
  const project = page.data.pendingProject
  const editor = instance(detail)
  wx.navigateTo = ({ url, events, success }) => {
    assert.match(url, /demo=1/)
    const channel = { on(name, callback) { events[name] = callback }, emit(name, value) { events[name](value) } }
    editor.getOpenerEventChannel = () => channel
    editor.onLoad({ id: project.id, demo: '1' })
    success({ eventChannel: channel })
  }
  page.openSchedule(event('', { id: project.id }))
  assert.equal(editor.data.project.id, project.id)
  await editor.toggleWeRun(event(true))
  assert.equal(page.data.lessonComplete, false)
  assert.equal(page.data.managerProjects.at(-1).werun_enabled, true)
  editor.setData({ planTimeMode: 'range', planStart: '18:30', planEnd: '20:00' })
  await editor.savePlanTime()
  assert.equal(page.data.managerProjects.at(-1).schedule.start_time, '18:30')
  assert.equal(page.data.lessonComplete, true)
})

test('movement lesson passes a simulated reading from check-in to the editable note', () => {
  const page = open('steps')
  wx.navigateTo = ({ events, success }) => {
    success({ eventChannel: { emit(_, project) {
      events.demoProjectUpdated({ ...project, werun_enabled: true })
    } } })
  }
  page.openSchedule()
  assert.equal(page.data.guideStep, 2)
  page.demoCheckIn()
  assert.equal(page.data.guideStep, 3)
  assert.equal(page.data.demoCards[0].my_checkin.werun_steps, 6428)
  page.openDemoNoteEditor()
  page.saveSampleNote(event('晚间散步'))
  assert.equal(page.data.savedDemoNote.werun_steps, 6428)
})

test('create uses the real form in demo mode and ignores late callbacks after restart', async () => {
  const page = open('projects')
  page.openProjects()
  let deliver
  wx.navigateTo = ({ url, events }) => {
    assert.match(url, /create.*demo=1/)
    deliver = events.demoProjectCreated
  }
  page.openCreate()
  const editor = instance(createPage)
  editor.onLoad({ demo: '1' })
  assert.equal(editor.demoMode, true)
  editor.getOpenerEventChannel = () => ({ emit: (_, data) => deliver(data) })
  editor.setData({ title: '学习', timeMode: 'range', start: '09:00', end: '09:30' })
  await editor.submit()
  assert.equal(page.data.pendingProject.title, '学习了么')
  assert.equal(page.data.pendingProject.schedule.start_time, '09:00')
  page.restartLesson()
  deliver({ title: '过期结果' })
  assert.equal(page.data.managerProjects.length, 1)
})
