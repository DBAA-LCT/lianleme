// 作者：DBAA-LCT｜今日随笔编辑与打卡记录管理
const { sessionFor } = require('./checkin-session')
const { deleteCheckin } = require('../../api/checkins')
const { clearNoteDraft } = require('../../storage/note-drafts')
const { ownTopicCheckin } = require('./feed')
const { HOME_TAB_PATH, tabIndexFor, syncPageTab } = require('../../utils/tab-gestures')
const api = require('../../api/request')
const { beijingTodayKey } = require('../../utils/habit-calendar')
const { ownTodayCheckin, ownTodayNote } = require('../../utils/today-posts')

const tabIndex = tabIndexFor(HOME_TAB_PATH)
module.exports = {
  async cancelTodayCheckin(project, checkin = project.my_checkin) {
    const session = sessionFor(this)
    if (this.data.selectionDate && this.data.selectionDate !== beijingTodayKey()) {
      await this.load()
      throw new Error('日期已更新，请查看今天的记录')
    }
    if (project.isGuide) this.clearGuideCheckin()
    else await deleteCheckin(checkin.id)
    if (!session.current()) return
    clearNoteDraft(session.userId, checkin.id)
    if (this.modalDrafts) delete this.modalDrafts[checkin.id]
    const current = this.data.projects.find(item => item.id === project.id) || project
    const records = current.my_checkins || (current.my_checkin ? [current.my_checkin] : [])
    if (!records.some(item => item.id === checkin.id)) return
    const remaining = records.filter(item => item.id !== checkin.id)
    const posts = (current.posts || []).filter(post => post.id !== checkin.id)
    this.projectMutationVersion = (this.projectMutationVersion || 0) + 1
    if (remaining.length) {
      this.updateProject(project.id, {
        checked_today: true,
        my_checkin: remaining[0],
        my_checkins: remaining,
        posts
      })
      return
    }
    this.reminderSettingsVersion = (this.reminderSettingsVersion || 0) + 1
    if (!project.isGuide && this.reminderRenewals)
      this.reminderRenewals.updateChoice(project.id, false)
    if (this.reminderTickets) delete this.reminderTickets[project.id]
    const me = checkin.user?.id || getApp().globalData?.user?.id
    this.updateProject(project.id, {
      checked_today: false,
      my_checkin: null,
      my_checkins: [],
      posts,
      reminderChecked: false,
      reminderId: '',
      reminderAt: '',
      today_users: (current.today_users || []).filter(person => person.id !== me),
      visibleUsers: (current.visibleUsers || []).filter(person => person.id !== me)
    })
  },
  editNote() {
    this.openNoteEditor(this.data.activeCard[0])
  },
  writeTopicNote() {
    const { todayTopic, feedProject } = this.data
    const project = this.data.projects.find(item => item.id === feedProject?.id) || feedProject
    const checkin = ownTopicCheckin(project)
    const existing = this.data.feedPosts.find(post => post.kind === 'topic' && post.isTodayMine)
    if (!todayTopic?.can_link_notes || !todayTopic.content || !(checkin || existing)) return
    if (existing?.topic?.content && existing.topic.content !== todayTopic.content) return
    const topic = existing?.topic || todayTopic
    return this.openNoteEditor(project, null, {
      project_id: project.id,
      local_date: topic.local_date,
      content: topic.content
    })
  },
  openNoteEditor(project, checkin = ownTodayNote(project), topic) {
    if (this.data.selectionDate && this.data.selectionDate !== beijingTodayKey()) {
      this.load()
      wx.showToast({ title: '日期已更新，请重新选择记录', icon: 'none' })
      return
    }
    if (
      (!checkin?.id && !topic) ||
      this.data.actionBusy ||
      this.data.undoing ||
      this.data.deletingPostId ||
      this.data.noteEditor
    )
      return
    this.setData(
      {
        noteEditor: {
          id: checkin?.id || '',
          projectId: checkin?.post_deleted ? project.id : '',
          ...(topic ? { topic } : {}),
          ...(project.isGuide ? { guideUserId: this.guideUser.id } : {})
        }
      },
      () => syncPageTab(this, tabIndex)
    )
  },
  closeNoteEditor() {
    this.setData({ noteEditor: null }, () => syncPageTab(this, tabIndex))
  },
  async onNoteSaved(event) {
    const id = event?.detail?.id || this.data.noteEditor?.id
    const wasOpen = this.data.feedOpen
    const project = ownTodayCheckin(this.data.feedProject, id)
      ? this.data.feedProject
      : this.data.projects.find(item => ownTodayCheckin(item, id)) || this.data.activeCard[0]
    this.closeNoteEditor()
    if (!this.visible) return
    this.pendingNoteId = id
    await this.load()
    if (!this.visible) return
    if (this.data.feedOpen) return this.loadDrawer()
    if (!wasOpen && project?.id && !this.data.noteEditor)
      return this.openFeed({ detail: { id: project.id } })
  },
  openCheckinRecords(event) {
    const project = this.data.activeCard[0]
    if (project?.id !== event.detail.id || !project.checkinRecords?.length) return
    this.setData({ recordHistoryId: project.id }, () => syncPageTab(this, tabIndex))
  },
  closeCheckinRecords() {
    this.setData({ recordHistoryId: '' }, () => syncPageTab(this, tabIndex))
  },
  editCheckinRecord(event) {
    const project = this.data.activeCard[0]
    if (project?.noteCheckinId !== event.currentTarget.dataset.id || this.data.undoing) return
    this.closeCheckinRecords()
    this.openNoteEditor(project)
  },
  cancelCheckinRecord(event) {
    return this.confirmCancelCheckin({
      detail: { id: this.data.recordHistoryId, checkinId: event.currentTarget.dataset.id }
    })
  },
  async confirmCancelCheckin(event) {
    const {
      activeCard: [project],
      actionBusy,
      favoriteBusyId,
      refreshing,
      undoing
    } = this.data
    const { id, checkinId } = event.detail
    const checkin = checkinId ? ownTodayCheckin(project, checkinId) : project?.my_checkin
    if (
      !this.visible ||
      actionBusy ||
      favoriteBusyId ||
      refreshing ||
      undoing ||
      !project?.checked_today ||
      project.id !== id ||
      !checkin?.id
    )
      return
    const session = sessionFor(this)
    this.setData({ undoing: true })
    try {
      const hasNote = checkin.content?.trim() || checkin.image_urls?.length
      const hasOtherRecords = (project.my_checkins?.length || 0) > 1
      const { confirm } = await new Promise((resolve, reject) =>
        wx.showModal({
          title: checkin.skipped ? '撤销今天的跳过？' : '取消这次打卡？',
          content:
            (checkin.skipped ? '撤销后，今天会恢复为待打卡。' : '') +
            (hasNote ? '此打卡的随笔和图片将一并删除，无法恢复。' : '') +
            (project.isGuide || hasOtherRecords ? '' : '该待办的待发送提醒也会取消。'),
          confirmText: checkin.skipped ? '撤销跳过' : '取消打卡',
          cancelText: checkin.skipped ? '保留跳过' : '保留打卡',
          confirmColor: '#86443d',
          success: resolve,
          fail: reject
        })
      )
      const active = this.data.activeCard[0]
      if (
        !session.current() ||
        !confirm ||
        !this.visible ||
        active?.id !== id ||
        !ownTodayCheckin(active, checkin.id)
      )
        return
      await this.cancelTodayCheckin(project, checkin)
      if (!session.current()) return
      if (this.data.reversingId === project.id) {
        clearTimeout(this.reverseTimer)
        this.reverseTimer = setTimeout(
          () => this.setData({ reversingId: '' }),
          this.checkinFeedbackMs
        )
      }
      if (this.visible)
        wx.showToast({ title: checkin.skipped ? '已撤销跳过' : '已取消打卡', icon: 'none' })
      if (this.visible && this.data.feedOpen && this.data.feedProject?.id === id)
        await this.loadDrawer()
    } catch (error) {
      if (session.current() && this.visible) api.errorToast(error)
    } finally {
      if (!this.unloaded) this.setData({ undoing: false })
    }
  }
}
