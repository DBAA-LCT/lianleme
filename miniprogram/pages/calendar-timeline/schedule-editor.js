// 作者：DBAA-LCT｜日程草稿、周期编辑与待办保存
const { buildSchedule } = require('../../models/schedule-form')
const api = require('../../api/request')
const {
  setPlanScheduleTime,
  createCalendarProject,
  arrangePlanProject,
  removePlanArrangement,
  editSchedule
} = require('../../api/schedule')
const { beijingTodayKey } = require('../../utils/habit-calendar')
const { validCalendarDate } = require('../../utils/planner-calendar')
const { isPlannedOn, planTimeOn } = require('../../models/schedule')
const { repeatModes, projectTime, prepareArrangement } = require('./schedule-draft')
const { UNSET_ICON, icons } = require('../../utils/project-icons')
const { timeText, timeMinute } = require('./layout')
const { colors } = require('./palette')

const scheduleEditor = {
  openNewSchedule(date, hour) {
    const start =
      hour != null
        ? hour * 60
        : date > beijingTodayKey()
          ? 9 * 60
          : Math.floor(timeMinute(this.data.nowTime) / 30) * 30
    this.openProjectDraft(date, start, Math.min(start + 60, 1439))
  },
  openProjectDraft(date, start, end) {
    if (this.data.modalOpen || this.data.rangeGoalDraft || !validCalendarDate(date)) return
    if (date < beijingTodayKey())
      return wx.showToast({ title: '历史日期不能新建日程', icon: 'none' })
    const existingChoices = (this.projects || [])
      .filter(
        project =>
          (project.is_project_member || project.visibility === 'public') &&
          !project.hidden &&
          (!project.today_only || project.today_only === date)
      )
      .map(project => {
        const time = planTimeOn(project, date)
        const planned = isPlannedOn(project, date) && !!(time.start_time || time.deadline)
        return {
          id: project.id,
          title: `${project.title} · ${planned ? '已安排' : '未安排'}`,
          planned,
          singleDayProject: !!project.today_only
        }
      })
    if (existingChoices.length) existingChoices.unshift({ id: '', title: '请选择待办' })
    this.setDraft({
      title: '',
      date,
      onlyToday: true,
      source: 'new',
      existingIndex: 0,
      timeMode: 'range',
      deadline: timeText(end),
      existingChoices,
      hasExistingChoices: !!existingChoices.length,
      existingTitle: existingChoices[0]?.title || '没有可选的待办',
      start: timeText(start),
      end: timeText(end),
      color: colors[0].value,
      emoji: UNSET_ICON,
      emojiOpen: false,
      repeatIndex: 0,
      selectedDays: {},
      cycleStart: date,
      workDays: '',
      restDays: ''
    })
  },
  requestAllDayProject(project) {
    this.setData({ projectTimeSavingId: project.id })
    const app = getApp()
    const version = app.sessionVersion
    wx.showModal({
      title: '改为全天？',
      content: `清除「${project.title}」的具体时间，保留原有安排和打卡记录。`,
      confirmText: '改为全天',
      success: ({ confirm }) => {
        if (confirm && this.visible && version === app.sessionVersion) {
          return this.saveProjectTime(project, { start_time: null, end_time: null })
        }
        if (!this.unloaded) this.setData({ projectTimeSavingId: '' })
      },
      fail: () => {
        if (!this.unloaded) this.setData({ projectTimeSavingId: '' })
      }
    })
  },
  async saveProjectTime(project, time, onSaved, schedule) {
    const app = getApp()
    const version = app.sessionVersion
    const anchor = this.data.anchor
    this.setData({ projectTimeSavingId: project.id })
    try {
      if (schedule) await editSchedule(project.id, schedule, time, project.dayDate)
      else if (project.dayDate) await arrangePlanProject(project.id, project.dayDate, time)
      else await setPlanScheduleTime(project.id, time)
      if (version !== app.sessionVersion || this.unloaded) return
      this.projectsRequest = null
      onSaved?.()
      if (!this.visible) return
      if (
        !time.start_time &&
        !time.deadline &&
        this.data.view === 'day' &&
        this.data.anchor === anchor
      )
        this.setData({ trayOpen: true })
      await this.loadRange()
      return true
    } catch (error) {
      if (this.visible && version === app.sessionVersion) api.errorToast(error)
    } finally {
      if (!this.unloaded) this.setData({ projectTimeSavingId: '' })
    }
  },
  setDraft(draft) {
    this.resetSheetKeyboard()
    this.setData({ modalOpen: draft })
    this.getTabBar?.()?.setData({ hidden: !!draft })
  },
  closeDraft() {
    if (!this.data.savingEvent) this.setDraft(null)
  },
  openDraftProjectDetails() {
    const { projectId } = this.data.modalOpen || {}
    if (!projectId || this.data.savingEvent) return
    this.setDraft(null)
    return this.openProjectDetails(projectId)
  },
  async removeDraftArrangement() {
    const draft = this.data.modalOpen
    if (!draft?.projectId || this.data.savingEvent || this.data.projectTimeSavingId) return
    const app = getApp()
    const version = app.sessionVersion
    this.setData({ savingEvent: true })
    try {
      const confirmed = await new Promise((resolve, reject) =>
        wx.showModal({
          title: '移除当天安排？',
          content: `将「${draft.title}」从 ${draft.date} 的日程中移除，保留待办和打卡记录。`,
          confirmText: '移除',
          confirmColor: '#A33838',
          success: ({ confirm }) => resolve(confirm),
          fail: reject
        })
      )
      if (!confirmed || !this.visible || this.unloaded || version !== app.sessionVersion) return
      await removePlanArrangement(draft.projectId, draft.date)
      if (this.unloaded || version !== app.sessionVersion) return
      this.projectsRequest = null
      this.setDraft(null)
      if (!this.visible) return
      await this.loadRange()
      if (this.visible && version === app.sessionVersion)
        wx.showToast({ title: '已移除当天安排', icon: 'success' })
    } catch (error) {
      if (this.visible && version === app.sessionVersion) api.errorToast(error)
    } finally {
      if (!this.unloaded) this.setData({ savingEvent: false })
    }
  },
  async saveDraftProjectTime() {
    const draft = this.data.modalOpen
    if (!draft?.projectId || this.data.savingEvent || this.data.projectTimeSavingId) return
    const time = projectTime(draft)
    if (!time) return wx.showToast({ title: '结束时间需晚于开始时间', icon: 'none' })
    let schedule
    if (
      !draft.singleDayProject &&
      (draft.repeatIndex !== draft.originalRepeatIndex || draft.repeatDirty)
    ) {
      const result = buildSchedule(repeatModes[draft.repeatIndex].id, draft)
      if (result.error) return wx.showToast({ title: result.error, icon: 'none' })
      schedule = result.schedule
    }
    this.setData({ savingEvent: true })
    try {
      const saved = await this.saveProjectTime(
        { id: draft.projectId, dayDate: draft.dayDate },
        time,
        () => {
          if (this.data.modalOpen?.projectId === draft.projectId) this.setDraft(null)
        },
        schedule
      )
      if (
        saved &&
        (time.start_time || time.deadline) &&
        this.visible &&
        this.data.view === 'day' &&
        this.data.anchor === draft.date
      ) {
        this.scrollToMinute(timeMinute(time.start_time || time.deadline))
      }
    } finally {
      if (!this.unloaded) this.setData({ savingEvent: false })
    }
  },
  blockBackgroundScroll() {},
  editDraft(event) {
    const field = event.currentTarget.dataset.field
    this.setData({
      [`modalOpen.${field}`]: event.detail.value,
      ...(['cycleStart', 'workDays', 'restDays'].includes(field)
        ? { 'modalOpen.repeatDirty': true }
        : {})
    })
  },
  selectDraftSource(event) {
    this.setData({ 'modalOpen.source': event.currentTarget.dataset.source })
  },
  pickExistingProject(event) {
    const index = Number(event.detail.value)
    const selected = this.data.modalOpen?.existingChoices?.[index]
    if (!selected) return
    this.setData({
      'modalOpen.existingIndex': index,
      'modalOpen.existingTitle': selected.title,
      'modalOpen.existingPlanned': !!selected.planned,
      'modalOpen.existingSingleDay': !!selected.singleDayProject,
      ...(selected.singleDayProject ? { 'modalOpen.onlyToday': true } : {})
    })
  },
  selectDraftTimeMode(event) {
    const { mode } = event.currentTarget.dataset
    this.setData({ 'modalOpen.timeMode': mode })
  },
  selectDraftScope(event) {
    const { scope } = event.currentTarget.dataset
    const draft = this.data.modalOpen
    if (
      !draft ||
      this.data.savingEvent ||
      (scope === 'recurring' && draft.source === 'existing' && draft.existingSingleDay)
    )
      return
    this.setData({ 'modalOpen.onlyToday': scope === 'day' })
  },
  pickRepeat(event) {
    const index = Number(event.detail.value)
    if (repeatModes[index])
      this.setData({ 'modalOpen.repeatIndex': index, 'modalOpen.repeatDirty': true })
  },
  toggleDraftWeekday(event) {
    const { day } = event.currentTarget.dataset
    const { selectedDays } = this.data.modalOpen
    this.setData({
      'modalOpen.selectedDays': { ...selectedDays, [day]: !selectedDays[day] },
      'modalOpen.repeatDirty': true
    })
  },
  toggleEmojiOptions() {
    this.setData({ 'modalOpen.emojiOpen': !this.data.modalOpen.emojiOpen })
  },
  pickEmoji(event) {
    const { value } = event.currentTarget.dataset
    if (icons.has(value)) this.setData({ 'modalOpen.emoji': value })
  },
  chooseColor(event) {
    this.setData({ 'modalOpen.color': event.currentTarget.dataset.color })
  },
  async createProject() {
    const draft = this.data.modalOpen
    if (
      !draft ||
      draft.id ||
      draft.projectId ||
      this.data.savingEvent ||
      !this.data.readyForProjects
    )
      return
    const arrangement = prepareArrangement(draft)
    if (arrangement.error) return wx.showToast({ title: arrangement.error, icon: 'none' })
    const { existing, selected, onlyToday, title, time, schedule, anchor } = arrangement
    const app = getApp()
    const version = app.sessionVersion
    this.setData({ savingEvent: true })
    try {
      if (existing) await arrangePlanProject(selected.id, draft.date, time, schedule)
      else
        await createCalendarProject({
          title,
          emoji: draft.emoji,
          color: onlyToday ? draft.color : '#D2C3F7',
          time,
          schedule,
          todayOnly: onlyToday ? draft.date : undefined
        })
      if (version !== app.sessionVersion || this.unloaded) return
      this.projectsRequest = null
      this.setDraft(null)
      if (!this.visible) return
      this.setData({ anchor })
      await this.loadRange()
      if (this.visible && this.data.view === 'day' && this.data.anchor === anchor) {
        const clockTime = time.start_time || time.deadline
        if (clockTime) this.scrollToMinute(timeMinute(clockTime))
        else this.scrollToRelevantHour()
      }
      if (this.visible)
        wx.showToast({
          title:
            existing && selected.planned
              ? '已更新安排'
              : onlyToday
                ? '已添加到当天'
                : existing
                  ? '已保存安排'
                  : '待办已创建',
          icon: 'success'
        })
    } catch (error) {
      if (version === app.sessionVersion && this.visible) api.errorToast(error)
    } finally {
      if (!this.unloaded) this.setData({ savingEvent: false })
    }
  }
}

module.exports = scheduleEditor
