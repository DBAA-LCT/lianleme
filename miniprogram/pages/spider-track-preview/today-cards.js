// 作者：DBAA-LCT｜今日清单排序、卡片生成与完成反馈
const api = require('../../api/request')
const projectApi = require('../../api/project-paths')
const { ownTodayNote, todayMedia } = require('../../utils/today-posts')
const { listedAvatar, cachedDownload } = require('../../storage/media-cache')
const { HOME_TAB_PATH, tabIndexFor, syncPageTab } = require('../../utils/tab-gestures')
const { timeText } = require('../../utils/reminders')
const { beijingTimeText, checkinTimeRange } = require('../../utils/habit-calendar')
const {
  CheckinState,
  todayCheckinState,
  checkinLabel,
  isCheckinResolved
} = require('../../models/plan-item')
const {
  projectIconBackground,
  completedProjectIcon,
  projectCompletionMotion
} = require('../../utils/project-icons')
const { clockText } = require('../../utils/checkin-timer')
const { durationGoalProgress } = require('../../utils/duration-goal')
const { projectTint } = require('../../utils/icon-tint')
const { prefersReducedMotion } = require('../../utils/motion-preference')
const { socialEnabled } = require('../../utils/social-mode')

const cardTextures = ['journal', 'cats', 'space']
const christmasCardStyles = ['pine', 'berry', 'snow', 'ribbons']
function cardDesignHash(id) {
  let hash = 0
  for (const char of String(id)) hash = (hash * 31 + char.charCodeAt(0)) >>> 0
  return hash
}
const tabIndex = tabIndexFor(HOME_TAB_PATH)
const niumaClockLinkLabels = new Map([
  ['上班了么', '去「牛马时钟」打卡上班'],
  ['下班了么', '去「牛马时钟」打卡下班']
])
const checkinTime = item => Date.parse(item.my_checkin?.created_at) || 0

function buildTodayCard(item, presentation, timing, selectionDate) {
  // 旧记录可能只提供开始时间，仍可用来预填提醒。
  const start = timing?.start_time
  const defaultReminderTime = start
    ? timeText(Date.parse(`${selectionDate}T${start}:00+08:00`) - 15 * 60000)
    : '20:00'
  const duration = item.my_checkin?.duration_seconds
  const goalRecords = item.my_checkins || (item.my_checkin ? [item.my_checkin] : [])
  const goalProgress = durationGoalProgress(item.duration_goal_minutes, goalRecords, selectionDate)
  const checkinRecords = (item.my_checkins || []).map(record => ({
    ...record,
    timeText: checkinTimeRange(record),
    durationText: record.duration_seconds ? clockText(record.duration_seconds) : ''
  }))
  const designHash = cardDesignHash(item.id)
  const state = todayCheckinState(item)
  const project = {
    ...presentation,
    cardTexture: cardTextures[designHash % cardTextures.length],
    checkinState: state,
    checkinStatusLabel: item.unplannedToday ? '今日未安排' : checkinLabel(state),
    christmasCardStyle: christmasCardStyles[designHash % christmasCardStyles.length],
    iconBackground: projectIconBackground(item.emoji),
    completedIllustration: completedProjectIcon(item.emoji),
    completionMotion: projectCompletionMotion(item.emoji),
    checkinTimeText: beijingTimeText(item.my_checkin?.created_at),
    checkinRecords,
    goalProgress,
    durationText: duration > 0 ? clockText(duration) : '',
    niumaClockLinkLabel: niumaClockLinkLabels.get(item.title) || ''
  }
  if (!project.reminderTime) project.reminderTime = defaultReminderTime
  return project
}

module.exports = {
  loadCardAvatars(card) {
    if (!card || card.isGuide || this.visible === false) return
    const media = todayMedia(this)
    const version = this.loadVersion
    for (const person of card.visibleUsers || []) {
      const url = person.avatar_url
      if (!url?.startsWith('/images/files/') || media.thumbnails.get(url) === person.avatar)
        continue
      cachedDownload(media.thumbnails, url, api.downloadThumbnail)
        .then(path => {
          if (
            this.visible === false ||
            version !== this.loadVersion ||
            todayMedia(this) !== media ||
            this.data.activeId !== card.id ||
            this.data.selectionDate !== media.day
          )
            return
          const users = this.data.activeCard[0]?.visibleUsers || []
          const index = users.findIndex(user => user.id === person.id && user.avatar_url === url)
          if (index >= 0 && users[index].avatar !== path) {
            this.setData({ [`activeCard[0].visibleUsers[${index}].avatar`]: path })
          }
        })
        .catch(() => {})
    }
  },
  presentProject(item) {
    const title = item.title || ''
    const note = ownTodayNote(item)
    const cardNote = note?.content || ''
    const users = item.today_users || []
    const names = users
      .slice(0, 2)
      .map(person => person.nickname || '微信用户')
      .join('、')
    const whoChecked = users.length
      ? names + (users.length > 2 ? '等 ' + users.length + ' 人' : '') + '已打卡'
      : '今天还没人打卡'
    const reminder = item.isGuide
      ? { reminderId: item.my_checkin && item.reminderChecked ? 'guide-reminder' : '' }
      : this.reminderRenewals?.cardState?.(item.id, getApp().globalData?.user?.id)
    const media = todayMedia(this)
    const visibleUsers = item.isGuide
      ? item.visibleUsers
      : users.slice(0, 3).map(person => ({
          ...person,
          avatar: listedAvatar(person, media)
        }))
    return {
      ...item,
      ...reminder,
      title,
      today_users: users,
      whoChecked,
      visibleUsers,
      can_manage_invite: item.can_manage_invite ?? item.can_invite,
      actionLabel: title.endsWith('么') ? title.slice(0, -1) : title,
      noteCheckinId: note?.id || '',
      noteActionLabel: cardNote.trim() || note?.image_urls?.length ? '编辑随笔' : '补写随笔',
      cardNote: cardNote.length > 72 ? cardNote.slice(0, 72) + '…' : cardNote
    }
  },
  async toggleFavorite(event) {
    if (this.data.favoriteBusyId) return
    const id = (event.detail && event.detail.id) || event.currentTarget.dataset.id
    const current = this.data.projects.find(item => item.id === id)
    if (!current) return
    this.setData({ favoriteBusyId: id })
    try {
      await api.request(projectApi.favoritePath(id), current.favorite ? 'DELETE' : 'POST')
      this.projectMutationVersion = (this.projectMutationVersion || 0) + 1
      this.showProjects(
        this.data.projects.map(item =>
          item.id === id ? { ...item, favorite: !item.favorite } : item
        )
      )
    } catch (error) {
      api.errorToast(error)
    } finally {
      this.setData({ favoriteBusyId: '' })
    }
  },
  showProjects(
    items,
    selectionDate = this.data.selectionDate,
    reversingId = this.data.reversingId,
    requestedId,
    rendered
  ) {
    const pending = []
    const completed = []
    const unplanned = []
    const unplannedProjects = this.unplannedProjects || []
    this.outsideTimerProject = unplannedProjects.find(
      item => item.id === this.data.checkinTimer?.id
    )
    const showUnplanned = !!unplannedProjects.length && this.data.showUnplanned
    const plannedItems = items.filter(item => !item.unplannedToday)
    const visibleItems = showUnplanned
      ? [...plannedItems, ...unplannedProjects.map(item => ({ ...item, unplannedToday: true }))]
      : plannedItems
    for (const item of visibleItems) {
      const timing = this.todayPlanDate === selectionDate && this.todayPlanTimes?.[item.id]
      const project = buildTodayCard(item, this.presentProject(item), timing, selectionDate)
      if (item.unplannedToday) unplanned.push(project)
      else if (isCheckinResolved(project.checkinState)) completed.push(project)
      else pending.push(project)
    }
    completed.sort((a, b) => checkinTime(b) - checkinTime(a))
    const planned = [...pending, ...completed]
    const projects = [...planned, ...unplanned]
    const current =
      selectionDate === this.data.selectionDate &&
      projects.find(item => item.id === this.data.activeId)
    const app = getApp()
    const joined = planned.find(item => item.id === app.globalData.joinedProjectId)
    if (joined) delete app.globalData.joinedProjectId
    const requested = requestedId && planned.find(item => item.id === requestedId)
    const active = requested || joined || current || projects[0]
    const editor = this.data.reminderEditor
    const closeRecords =
      this.data.recordHistoryId &&
      (active?.id !== this.data.recordHistoryId ||
        !active.checkinRecords.length ||
        selectionDate !== this.data.selectionDate)
    const cardTints = Object.fromEntries(
      projects.map(item => [item.id, projectTint(item.emoji, item.color)])
    )
    const shareable = planned.filter(item => !item.isGuide)
    const done = shareable.filter(item => item.checkinState === CheckinState.CHECKED_IN).length
    const christmasProgress = shareable.length
      ? {
          done,
          total: shareable.length,
          lights: done === shareable.length ? 3 : Math.ceil((done * 2) / shareable.length),
          complete: done === shareable.length
        }
      : null
    this.setData(
      {
        projects,
        cardTints,
        showUnplanned,
        unplannedCount: unplannedProjects.length,
        canResumeOutsideTimer: !!this.outsideTimerProject,
        hasShareableProjects: socialEnabled() && shareable.length > 0,
        christmasProgress,
        activeCard: active ? [active] : [],
        activeId: active?.id || '',
        selectionDate,
        ...(editor &&
        (!active?.favorite ||
          editor.id !== active.id ||
          editor.manage !== isCheckinResolved(active.checkinState) ||
          selectionDate !== this.data.selectionDate)
          ? { reminderEditor: null }
          : {}),
        ...(closeRecords ? { recordHistoryId: '' } : {}),
        reversingId
      },
      closeRecords
        ? () => {
            syncPageTab(this, tabIndex)
            rendered?.()
          }
        : rendered
    )
    this.loadCardAvatars(active)
    this.scheduleReminderRefresh()
  },
  updateProject(id, patch) {
    const { projects } = this.data
    const reverse =
      patch.checked_today === false &&
      this.data.undoing &&
      this.visible &&
      todayCheckinState(projects.find(item => item.id === id) || {}) !== CheckinState.SKIPPED &&
      !prefersReducedMotion()
    const items = projects.map(item => (item.id === id ? { ...item, ...patch } : item))
    const reveal =
      patch.checked_today === true &&
      todayCheckinState(patch) === CheckinState.CHECKED_IN &&
      this.visible &&
      this.data.finishingId === id
    if (!reveal) {
      this.showProjects(items, this.data.selectionDate, reverse ? id : '')
      return
    }
    const row = items.find(item => item.id === id)
    if (!row) return
    this.setData({ awaitingQueueId: id, queueScrollTarget: '' })
    // Put the newest completion first even if two server timestamps tie.
    this.showProjects(
      [row, ...items.filter(item => item !== row)],
      this.data.selectionDate,
      '',
      undefined,
      () => {
        if (this.data.awaitingQueueId !== id || !this.visible) return
        const target = 'queue-row-' + id
        this.setData({ queueScrollTarget: target }, () => this.revealQueueCompletion(id, target))
      }
    )
  },

  revealQueueCompletion(id, target, attempt = 0) {
    if (this.data.awaitingQueueId !== id || !this.visible) return
    const reveal = () => this.setData({ awaitingQueueId: '', queueScrollTarget: '' })
    if (!this.createSelectorQuery) {
      reveal()
      return
    }
    const query = this.createSelectorQuery()
    query.select('.queue-list').boundingClientRect()
    query.select('#' + target).boundingClientRect()
    query.exec(([list, row] = []) => {
      if (this.data.awaitingQueueId !== id || !this.visible) return
      if (
        list &&
        row &&
        row.height > 0 &&
        row.top >= list.top - 1 &&
        row.bottom <= list.bottom + 1
      ) {
        reveal()
      } else if (attempt < 15) {
        this.queueRevealTimer = setTimeout(
          () => this.revealQueueCompletion(id, target, attempt + 1),
          32
        )
      } else {
        reveal()
      }
    })
  }
}
