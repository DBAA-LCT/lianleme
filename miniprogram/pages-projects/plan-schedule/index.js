// 作者：DBAA-LCT｜排程编辑交互逻辑
const projectApi = require('../../api/project-paths')
const { buildSchedule } = require('../../models/schedule-form')
const sheetKeyboard = require('../../utils/sheet-keyboard')
const api = require('../../api/request')
const { getPlanProjects, removePlanProject, setPlanSchedule, setPlanScheduleTime, arrangePlanProject } = require('../../api/schedule')
const { beijingTodayKey } = require('../../utils/habit-calendar')
const { weekdays, scheduleModes, scheduleLabel, planTimingOn } = require('../../models/schedule')
const { PlanTimeMode, planTimeOptions, planTimePayload, planTimeLabel } = require('../../models/plan-item')
const { iconGroups, icons } = require('../../utils/project-icons')
const { durationLabel } = require('../../utils/duration-goal')
const { socialEnabled } = require('../../utils/social-mode')

const defaultTiming = ({ schedule, today_only, day_times }) => planTimingOn(
  { schedule, today_only, day_times: today_only ? day_times : undefined }, today_only || beijingTodayKey()
)

function scheduleDraft(schedule = { mode: 'daily' }) {
  return {
    mode: !schedule.mode || schedule.mode === 'none' ? 'daily' : schedule.mode,
    selectedDays: Object.fromEntries((schedule.weekdays || []).map(day => [day, true])),
    workDays: String(schedule.work_days || ''),
    restDays: String(schedule.rest_days || ''),
    startDate: schedule.start_date || beijingTodayKey()
  }
}

const { shareToday } = require('../../utils/share-today')

const { projectInviteCover, drawProjectInviteCover } = require('../utils/share-poster')
const invitePage = '/pages/project-invite/project-invite'

Page({
  ...sheetKeyboard,
  onShareAppMessage(event) {
    if (event?.from !== 'button') return shareToday()
    const record = socialEnabled() ? this.data.uidRecord : null
    const credential = record?.uid && record.shareable ? '?uid=' + record.uid : record?.token ? '?token=' + record.token : ''
    const query = credential && record.share_mode ? credential + '&mode=' + encodeURIComponent(record.share_mode) : credential
    return query && !this.data.saving
      ? { title: '邀请你一起打卡 · ' + record.title, path: invitePage + query, imageUrl: this.coverPath || projectInviteCover }
      : shareToday()
  },
  onReady() { this.coverReady = true; this.prepareCover() },
  prepareCover() {
    const title = this.data.uidRecord?.title
    if (!this.coverReady || !title || this.coverTitle === title) return
    this.coverTitle = title
    this.coverPath = ''
    this.createSelectorQuery().select('#inviteCoverCanvas').fields({ node: true }).exec(async ([result]) => {
      if (this.unloaded || !result?.node) return
      try {
        const path = await drawProjectInviteCover(result.node, title)
        if (!this.unloaded && this.coverTitle === title) this.coverPath = path
      } catch (_) {
        // The bundled cover is ready even if canvas export is unavailable.
      }
    })
  },
  data: {
    sheetKeyboardHeight: 0, sheetScrollTarget: '',
    project: null,
    loading: true, demoMode: false,
    loadError: false,
    saving: false,
    sheet: '', repeatLabel: '', membersLabel: '', singleMember: false, uidRecord: null, uidLoading: false, uidError: false, uidCopied: false,
    socialEnabled: socialEnabled(),
    iconGroups, iconRecord: null, iconLoading: false, iconError: false, emoji: '',
    modes: scheduleModes, durationGoalLabel: '', durationGoalDraft: '',
    weekdays,
    mode: 'daily',
    selectedDays: {},
    workDays: '',
    restDays: '',
    startDate: '', planStart: '09:00', planEnd: '10:00', timeLabel: '',
    planDeadline: '10:00', planTimeMode: PlanTimeMode.ALL_DAY, planTimeIndex: 0,
    planTimeLabels: planTimeOptions.map(option => option.label)
  },
  onLoad({ id, edit, demo } = {}) {
    this.editScheduleOnLoad = edit === 'schedule'
    this.projectId = id
    if (demo === '1') {
      this.setData({ demoMode: true })
      wx.setNavigationBarTitle({ title: '待办详情 · 演示' })
      this.getOpenerEventChannel().on('demoProject', project => {
        this.demoProject = project
        this.load()
      })
      return
    }
    return this.load()
  },
  onHide() { this.resetSheetKeyboard() },
  onUnload() { this.unloaded = true; clearTimeout(this.uidCopyTimer) },
  async load() {
    this.setData({ loading: true, loadError: false })
    try {
      let project = this.demoProject
      if (!this.data.demoMode) {
        await getApp().ensureLogin()
        project = (await getPlanProjects()).find(item => item.id === this.projectId && !item.hidden)
      }
      if (!project) throw new Error('待办不存在')
      if (this.unloaded) return
      const singleMember = project.visibility === 'private'
        ? !(project.member_count > 1)
        : project.member_count === 1 && project.is_project_member !== false
      this.setData({
        trackSteps: require('../../utils/werun').enabled(project),
        project, repeatLabel: project.today_only ? project.today_only + ' · 仅当天' : scheduleLabel(project.schedule),
        timeLabel: planTimeLabel(defaultTiming(project)),
        durationGoalLabel: project.duration_goal_minutes ? durationLabel(project.duration_goal_minutes * 60) : '',
        singleMember, canDeleteProject: singleMember && !project.starter_mode,
        membersLabel: singleMember && project.visibility !== 'public' ? '私密'
          : Number.isInteger(project.member_count) ? project.member_count + ' 人' : '—',
        loading: false
      })
      if (this.editScheduleOnLoad && !project.today_only) {
        this.editScheduleOnLoad = false
        this.setData({ sheet: 'schedule', ...scheduleDraft(project.schedule) })
      }
      if (!this.data.demoMode && socialEnabled()) this.loadUid()
    } catch (error) {
      if (!this.unloaded) this.setData({ loading: false, loadError: true })
    }
  },
  saveDemoProject(project) {
    this.demoProject = project
    this.closeSheet()
    this.getOpenerEventChannel().emit('demoProjectUpdated', project)
    return this.load()
  },
  async removeProject(event) {
    if (this.data.demoMode) return
    const { project, saving, singleMember, canDeleteProject } = this.data
    if (!project || saving || (!singleMember && !Number.isInteger(project.member_count))) return
    const deleting = canDeleteProject && event?.currentTarget?.dataset?.action !== 'leave'
    this.setData({ saving: true })
    try {
      const confirmed = await new Promise((resolve, reject) => wx.showModal({
        title: deleting ? '确认删除待办？' : '确认退出待办？',
        confirmText: deleting ? '删除' : '退出',
        ...(!deleting && { content: '退出后，需要通过邀请重新加入。' }),
        success: ({ confirm }) => resolve(confirm), fail: reject
      }))
      if (!confirmed || this.unloaded) return
      await removePlanProject(project.id, deleting ? 'delete' : 'leave')
      if (!this.unloaded) wx.navigateBack()
    } catch (error) {
      if (!this.unloaded) api.errorToast(error)
    } finally {
      if (!this.unloaded) this.setData({ saving: false })
    }
  },
  selectMode(event) { this.setData({ mode: event.detail.value }) },
  toggleWeekday(event) {
    const { day } = event.currentTarget.dataset
    this.setData({ selectedDays: { ...this.data.selectedDays, [day]: !this.data.selectedDays[day] } })
  },
  setWorkDays(event) { this.setData({ workDays: event.detail.value }) },
  setRestDays(event) { this.setData({ restDays: event.detail.value }) },
  setStartDate(event) { this.setData({ startDate: event.detail.value }) },
  projectPath(suffix) { return projectApi.projectPath(this.projectId, suffix) },
  openSheet(event) {
    const { sheet } = event.currentTarget.dataset
    const { saving, project, iconRecord } = this.data
    if (saving || !project) return
    const timing = sheet === 'time' ? defaultTiming(project) : null
    const planTimeIndex = timing ? Math.max(0, planTimeOptions.findIndex(option => option.id === timing.timeMode)) : 0
    this.setData({ sheet, ...(sheet === 'schedule' ? scheduleDraft(project.schedule) : {}),
      ...(timing ? { planTimeIndex, planTimeMode: planTimeOptions[planTimeIndex].id, planDeadline: timing.deadline || '10:00',
        planStart: timing.start_time || '09:00', planEnd: timing.end_time || '10:00' } : {}),
      ...(sheet === 'icon' ? { emoji: iconRecord?.emoji || project.emoji } : {}),
      ...(sheet === 'duration-goal' ? { durationGoalDraft: String(project.duration_goal_minutes || '') } : {}) })
    if (sheet === 'icon' && !iconRecord) this.loadIcon()
  },
  closeSheet() {
    if (this.data.saving) return
    this.resetSheetKeyboard()
    this.setData({ sheet: '' })
  },
  setDurationGoal({ detail: { value } }) {
    this.setData({ durationGoalDraft: value })
  },
  async saveDurationGoal() {
    const { project, saving, durationGoalDraft } = this.data
    if (!project || saving) return
    const value = durationGoalDraft.trim()
    const minutes = value === '' ? null : Number(value)
    if (minutes !== null && (!/^\d+$/.test(value) || minutes < 1 || minutes > 1440)) {
      wx.showToast({ title: '请输入 1–1440 分钟', icon: 'none' })
      return
    }
    if (minutes === (project.duration_goal_minutes || null)) return this.closeSheet()
    if (this.data.demoMode) return this.saveDemoProject({ ...project, duration_goal_minutes: minutes })
    this.setData({ saving: true })
    try {
      const { duration_goal_minutes } = await api.request(this.projectPath('/my-duration-goal'), 'PUT', { minutes })
      if (!this.unloaded) {
        this.resetSheetKeyboard()
        this.setData({ project: { ...project, duration_goal_minutes }, sheet: '',
          durationGoalLabel: duration_goal_minutes ? durationLabel(duration_goal_minutes * 60) : '' })
      }
    } catch (error) {
      if (!this.unloaded) api.errorToast(error)
    } finally {
      if (!this.unloaded) this.setData({ saving: false })
    }
  },
  editStepGoal() {
    const { project, saving, trackSteps } = this.data
    if (!project || saving || !trackSteps) return
    wx.showModal({
      editable: true, title: '每日步数目标', content: String(project.step_goal || ''),
      placeholderText: '例如 8000，留空关闭目标', confirmText: '保存',
      success: async ({ confirm, content }) => {
        if (!confirm || this.unloaded || this.data.saving) return
        const value = (content || '').trim()
        const steps = value === '' ? null : Number(value)
        if (steps !== null && (!/^\d+$/.test(value) || steps < 1 || steps > 100000)) {
          return wx.showToast({ title: '请输入 1–100000 步', icon: 'none' })
        }
        if (steps === (project.step_goal || null)) return
        if (this.data.demoMode) return this.saveDemoProject({ ...project, step_goal: steps })
        this.setData({ saving: true })
        try {
          const { step_goal } = await api.request(this.projectPath('/my-step-goal'), 'PUT', { steps })
          if (!this.unloaded) this.setData({ 'project.step_goal': step_goal })
        } catch (error) {
          if (!this.unloaded) api.errorToast(error)
        } finally {
          if (!this.unloaded) this.setData({ saving: false })
        }
      }
    })
  },
  retryWeRun() {
    return require('../../utils/werun').retryAuthorization()
  },
  async toggleWeRun({ detail: { value } }) {
    if (this.data.demoMode) return this.saveDemoProject({ ...this.data.project, werun_enabled: value })
    const { trackSteps } = this.data
    this.setData({ saving: true, trackSteps: value })
    try {
      await api.request(this.projectPath('/my-werun'), 'PUT', { enabled: value })
      if (!this.unloaded) this.setData({ 'project.werun_enabled': value })
    } catch (error) {
      if (!this.unloaded) {
        this.setData({ trackSteps })
        api.errorToast(error)
      }
    } finally {
      if (!this.unloaded) this.setData({ saving: false })
    }
  },
  async selectCheckinMode({ currentTarget: { dataset: { mode } } }) {
    const { project, saving } = this.data
    if (saving || !project || !['normal', 'timer', 'skip'].includes(mode)) return
    const projectDefault = project.starter_mode || 'normal'
    if (mode === (project.checkin_mode || projectDefault)) return
    const preference = mode === projectDefault ? null : mode
    if (this.data.demoMode) return this.saveDemoProject({ ...project, checkin_mode: preference })
    this.setData({ saving: true, project: { ...project, checkin_mode: preference } })
    try {
      const { checkin_mode, share_mode } = await api.request(this.projectPath('/my-checkin-mode'), 'PUT', { mode: preference })
      if (this.unloaded) return
      const uidRecord = this.data.uidRecord
      this.setData({ project: { ...project, checkin_mode },
        ...(uidRecord ? { uidRecord: { ...uidRecord, share_mode } } : {}) })
    } catch (error) {
      if (!this.unloaded) {
        this.setData({ project })
        api.errorToast(error)
      }
    } finally {
      if (!this.unloaded) this.setData({ saving: false })
    }
  },
  pickPlanStart(event) { this.setData({ planStart: event.detail.value }) },
  pickPlanEnd(event) { this.setData({ planEnd: event.detail.value }) },
  pickPlanDeadline(event) { this.setData({ planDeadline: event.detail.value }) },
  pickPlanTimeMode(event) {
    const index = Number(event.detail.value)
    if (planTimeOptions[index]) this.setData({ planTimeIndex: index, planTimeMode: planTimeOptions[index].id })
  },
  async savePlanTime() {
    const { project, saving, planStart, planEnd, planTimeMode, planDeadline } = this.data
    if (saving || !project) return
    const time = planTimePayload(planTimeMode, planStart, planEnd, planDeadline)
    if (!time) return wx.showToast({ title: '结束时间需晚于开始时间', icon: 'none' })
    if (this.data.demoMode) {
      const schedule = { ...project.schedule, start_time: null, end_time: null, deadline: null, ...time }
      if (!schedule.mode || schedule.mode === 'none') schedule.mode = 'daily'
      this.saveDemoProject({ ...project, schedule })
      return this.getOpenerEventChannel().emit('demoTimeSaved', project.id)
    }
    this.setData({ saving: true })
    try {
      let updated
      if (project.today_only && project.day_times?.[project.today_only]) {
        await arrangePlanProject(project.id, project.today_only, time)
        updated = { ...project, day_times: { ...project.day_times, [project.today_only]: time } }
      } else {
        const { schedule } = await setPlanScheduleTime(project.id, time)
        updated = { ...project, schedule }
      }
      if (!this.unloaded) this.setData({ project: updated, timeLabel: planTimeLabel({ ...time, timeMode: planTimeMode }), sheet: '' })
    } catch (error) {
      if (!this.unloaded) api.errorToast(error)
    } finally {
      if (!this.unloaded) this.setData({ saving: false })
    }
  },
  ignoreSheetTouch() {},
  async loadIcon() {
    if (this.data.iconLoading) return
    if (this.data.demoMode) {
      const { emoji } = this.data.project
      this.setData({ iconRecord: { emoji }, emoji })
      return
    }
    this.setData({ iconLoading: true, iconError: false })
    try {
      const iconRecord = await api.request(this.projectPath('/my-icon'))
      if (!this.unloaded) this.setData({ iconRecord, emoji: iconRecord.emoji })
    } catch (_) {
      if (!this.unloaded) this.setData({ iconError: true })
    } finally {
      if (!this.unloaded) this.setData({ iconLoading: false })
    }
  },
  pickEmoji(event) {
    const { value } = event.currentTarget.dataset
    if (icons.has(value)) return this.saveIcon(value)
  },
  async saveIcon(emoji) {
    const { project, iconRecord, saving } = this.data
    if (saving || !iconRecord || !emoji) return
    if (emoji === iconRecord.emoji) return this.closeSheet()
    if (this.data.demoMode) {
      this.setData({ iconRecord: { emoji }, emoji })
      return this.saveDemoProject({ ...project, emoji })
    }
    this.setData({ saving: true })
    try {
      const updated = await api.request(this.projectPath('/my-icon'), 'PUT',
        { emoji: emoji === iconRecord.default_emoji ? null : emoji })
      if (!this.unloaded) this.setData({ project: { ...project, ...updated }, trackSteps: require('../../utils/werun').enabled({ ...project, ...updated }), iconRecord: updated, emoji: updated.emoji, sheet: '' })
    } catch (error) {
      if (!this.unloaded) api.errorToast(error)
    } finally {
      if (!this.unloaded) this.setData({ saving: false })
    }
  },
  async loadUid() {
    if (this.data.demoMode || !socialEnabled()) return
    if (this.data.uidLoading) return
    this.setData({ uidLoading: true, uidError: false })
    try {
      const uidRecord = await api.request(this.projectPath('/invite'))
      if (!this.unloaded) this.setData({ uidRecord }, () => this.prepareCover())
    } catch (_) {
      if (!this.unloaded) this.setData({ uidError: true })
    } finally {
      if (!this.unloaded) this.setData({ uidLoading: false })
    }
  },
  copyUid() {
    const uid = this.data.uidRecord?.uid || this.data.uidRecord?.code
    if (!uid || this.data.saving) return
    wx.setClipboardData({
      data: uid,
      success: () => {
        const current = this.data.uidRecord?.uid || this.data.uidRecord?.code
        if (this.unloaded || current !== uid) return
        clearTimeout(this.uidCopyTimer)
        this.setData({ uidCopied: true })
        this.uidCopyTimer = setTimeout(() => this.setData({ uidCopied: false }), 1800)
      },
      fail: () => { if (!this.unloaded) wx.showToast({ title: '复制失败，请重试', icon: 'none' }) }
    })
  },
  confirmUidReset() {
    if (this.data.saving || !this.data.uidRecord) return
    wx.showModal({ title: '重新生成待办 UID？', content: '旧 UID 和旧分享链接会失效，已加入的成员可以继续打卡。',
      confirmText: '重新生成', success: ({ confirm }) => { if (confirm && !this.unloaded) this.resetUid() } })
  },
  async resetUid() {
    if (this.data.demoMode) return
    if (this.data.saving) return
    this.setData({ saving: true })
    try {
      const uidRecord = await api.request(this.projectPath('/invite'), 'POST')
      if (!this.unloaded) {
        clearTimeout(this.uidCopyTimer)
        this.setData({ uidRecord, uidCopied: false })
      }
    } catch (error) {
      if (!this.unloaded) api.errorToast(error)
    } finally {
      if (!this.unloaded) this.setData({ saving: false })
    }
  },
  async save() {
    const { saving, project, mode, selectedDays, startDate, workDays, restDays } = this.data
    if (saving || !project) return
    const { schedule, error } = buildSchedule(mode, { selectedDays, cycleStart: startDate, workDays, restDays })
    if (error) return wx.showToast({ title: error, icon: 'none' })
    if (this.data.demoMode) {
      if (mode === 'once') schedule.start_date = beijingTodayKey()
      return this.saveDemoProject({ ...project, schedule: { ...project.schedule, ...schedule } })
    }
    this.setData({ saving: true })
    this.resetSheetKeyboard()
    try {
      const { schedule: savedSchedule } = await setPlanSchedule(project.id, schedule)
      if (!this.unloaded) {
        const updated = { ...project, schedule: savedSchedule }
        if (savedSchedule.mode === 'once') updated.included = true
        this.setData({ project: updated, repeatLabel: scheduleLabel(savedSchedule), timeLabel: planTimeLabel(defaultTiming(updated)), sheet: '' })
      }
    } catch (error) {
      if (!this.unloaded) api.errorToast(error)
    } finally {
      if (!this.unloaded) this.setData({ saving: false })
    }
  }
})
