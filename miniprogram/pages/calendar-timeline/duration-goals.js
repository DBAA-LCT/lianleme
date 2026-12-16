// 作者：DBAA-LCT｜日程时间轴时长目标逻辑
const { durationLabel } = require('../../utils/duration-goal')
const { getPlanDurationGoals, savePlanDurationGoal, removePlanDurationGoal } = require('../../api/schedule')
const { readDate, validCalendarDate } = require('../../utils/planner-calendar')
const { newRequestId } = require('../../utils/reminders')
const { lastDate, offsetDate } = require('./layout')

const toast = title => wx.showToast({ title, icon: 'none' })

const rangeGoalData = {
  rangeGoals: [], rangeGoalsLoading: true, rangeGoalError: false,
  rangeGoalDraft: null, rangeGoalProjects: [], rangeGoalSaving: false
}

const rangeGoalMethods = {
  async loadRangeGoals() {
    if (this.data.view !== 'agenda') return
    const app = getApp()
    const session = app.sessionVersion
    const request = this.rangeGoalRequest = {}
    const current = () => !this.unloaded && this.rangeGoalRequest === request && session === app.sessionVersion
    if (this.rangeGoalSession !== session) {
      this.rangeGoalSession = session
      this.setRangeGoalDraft(null)
      this.setData({ rangeGoals: [], rangeGoalsLoading: true, rangeGoalError: false, rangeGoalSaving: false })
    }
    try {
      const goals = await getPlanDurationGoals()
      if (!current()) return
      const rangeGoals = goals.map(goal => {
        const target = goal.target_minutes * 60
        return {
          ...goal, elapsedLabel: durationLabel(goal.completed_seconds), targetLabel: durationLabel(target),
          percent: Math.min(100, Math.floor(goal.completed_seconds / target * 100))
        }
      })
      this.setData({ rangeGoals, rangeGoalsLoading: false, rangeGoalError: false })
    } catch (_) {
      if (current()) this.setData({ rangeGoalsLoading: false, rangeGoalError: true })
    }
  },
  setRangeGoalDraft(draft) {
    if (this.data.rangeGoalDraft === draft) return
    this.resetSheetKeyboard()
    this.setData({ rangeGoalDraft: draft })
    this.getTabBar?.()?.setData({ hidden: !!draft })
  },
  openRangeGoal(event) {
    if (this.data.modalOpen || !this.data.readyForProjects || this.data.rangeGoalSaving) return
    const id = event.currentTarget.dataset.id
    const goal = this.data.rangeGoals.find(item => item.id === id)
    const projects = (this.projects || []).filter(project => !project.today_only &&
      ((!project.hidden && (project.is_project_member !== false || project.visibility === 'public')) || project.id === goal?.project_id))
    if (!projects.length) return toast('请先创建或加入一个待办')
    const choices = [{ id: '', title: '请选择待办' }, ...projects.map(({ id, title }) => ({ id, title }))]
    const projectIndex = goal ? choices.findIndex(project => project.id === goal.project_id) : 0
    if (projectIndex < 0) return toast('该待办暂不可用')
    const { today } = this.data
    const nextMonth = offsetDate(today, 29)
    this.setData({ rangeGoalProjects: choices })
    this.setRangeGoalDraft({
      id: goal?.id || '', requestId: goal?.id || newRequestId(), projectIndex,
      start: goal?.start_date || (today === lastDate ? offsetDate(today, -1) : today),
      end: goal?.end_date || (nextMonth > lastDate ? lastDate : nextMonth),
      hours: goal ? String(Math.round(goal.target_minutes / 60 * 100) / 100) : ''
    })
  },
  editRangeGoal(event) {
    const draft = this.data.rangeGoalDraft
    if (!draft || this.data.rangeGoalSaving) return
    const { field } = event.currentTarget.dataset
    const value = field === 'projectIndex' ? Number(event.detail.value) : event.detail.value
    this.setData({ rangeGoalDraft: { ...draft, [field]: value } })
  },
  closeRangeGoal() {
    if (!this.data.rangeGoalSaving) this.setRangeGoalDraft(null)
  },
  saveRangeGoal() {
    const draft = this.data.rangeGoalDraft
    if (!draft || this.data.rangeGoalSaving) return
    const projectId = this.data.rangeGoalProjects[draft.projectIndex]?.id
    if (!projectId) return toast('请选择待办')
    if (!validCalendarDate(draft.start) || !validCalendarDate(draft.end) || draft.start >= draft.end) {
      return toast('结束日期需晚于开始日期')
    }
    const minutes = Math.round(Number(draft.hours) * 60)
    if (!Number.isSafeInteger(minutes) || minutes < 1) return toast('请输入目标时长（至少 1 分钟）')
    const available = (readDate(draft.end) - readDate(draft.start)) / 60000 + 1440
    if (minutes > available) return toast('目标时长超过所选日期的总时长')
    return this.writeRangeGoal(() => savePlanDurationGoal(draft.requestId, {
      project_id: projectId, start_date: draft.start, end_date: draft.end, target_minutes: minutes
    }))
  },
  deleteRangeGoal() {
    const draft = this.data.rangeGoalDraft
    if (!draft?.id || this.data.rangeGoalSaving) return
    const session = getApp().sessionVersion
    wx.showModal({
      title: '删除阶段目标？', content: '删除后会保留已有打卡记录。', confirmText: '删除', confirmColor: '#A33838',
      success: ({ confirm }) => {
        if (confirm && !this.unloaded && this.visible && session === getApp().sessionVersion &&
          this.data.rangeGoalDraft === draft && !this.data.rangeGoalSaving) {
          return this.writeRangeGoal(() => removePlanDurationGoal(draft.id))
        }
      }
    })
  },
  async writeRangeGoal(write) {
    const app = getApp()
    const session = app.sessionVersion
    const current = () => !this.unloaded && session === app.sessionVersion
    this.setData({ rangeGoalSaving: true })
    try {
      await write()
      if (!current()) return
      this.setRangeGoalDraft(null)
      await this.loadRangeGoals()
    } catch (error) {
      if (current() && this.visible) toast(error.message || '操作失败，请重试')
    } finally {
      if (current()) this.setData({ rangeGoalSaving: false })
    }
  }
}

module.exports = { rangeGoalData, rangeGoalMethods }
