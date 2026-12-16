// 作者：DBAA-LCT｜话题抽取、发布、投票与额度校验
const projectApi = require('../../api/project-paths')
const { HOME_TAB_PATH, tabIndexFor, syncPageTab } = require('../../utils/tab-gestures')
const api = require('../../api/request')
const { todayMedia } = require('../../utils/today-posts')
const { cachedDownload, listedAvatar } = require('../../storage/media-cache')

const tabIndex = tabIndexFor(HOME_TAB_PATH)
const topicVoteOptionLimit = 10
function hasCustomTopicQuota(quota) {
  return quota?.unlimited === true || quota?.remaining > 0
}
const topicActions = {
  openTopicReplacement() {
    if (!this.data.todayTopic?.can_publish || this.data.topicSaving) return
    this.setData({ topicPickerOpen: true, topicError: '', noteAnchor: 'topic-picker-start' })
    syncPageTab(this, tabIndex)
  },
  async drawTodayTopic() {
    const { feedProject, todayTopic, topicDrawing, topicSaving } = this.data
    if (!feedProject || !todayTopic?.can_publish || topicDrawing || topicSaving) return
    const version = this.feedVersion
    const request = (this.topicDrawRequest = {})
    const isCurrent = () => version === this.feedVersion && this.topicDrawRequest === request
    this.setData({
      topicPickerOpen: true,
      topicDrawing: true,
      topicError: '',
      noteAnchor: 'topic-picker-start'
    })
    syncPageTab(this, tabIndex)
    try {
      const draw = await api.request(projectApi.projectPath(feedProject.id, '/today-topic/draw'))
      if (!isCurrent()) return
      if (draw.local_date !== todayTopic.local_date) {
        await this.loadDrawer()
        return
      }
      this.setData({ topicChoices: draw.choices, topicSelection: -1, topicVoteDraft: null })
    } catch (error) {
      if (!isCurrent()) return
      if (error.statusCode === 403) {
        await this.loadDrawer()
        if (this.data.feedOpen && this.data.feedProject?.id === feedProject.id)
          api.errorToast(error)
        return
      }
      this.setData({ topicError: error.message || '抽题失败，请重试。' })
    } finally {
      if (isCurrent()) {
        this.topicDrawRequest = null
        this.setData({ topicDrawing: false })
      }
    }
  },
  async loadCustomTopicQuota(version = this.feedVersion) {
    try {
      const quota = await api.request('/me/topic-quota')
      if (version === this.feedVersion && Number.isInteger(quota?.remaining))
        this.setData({ topicQuota: quota })
    } catch (_) {}
  },
  openCustomTopic() {
    if (!this.data.todayTopic?.can_create_custom || this.data.topicDrawing || this.data.topicSaving)
      return
    if (!hasCustomTopicQuota(this.data.topicQuota)) {
      wx.navigateTo({ url: '/pages-account/topic-quota/index' })
      return
    }
    this.setData({
      topicPickerOpen: true,
      customTopicOpen: true,
      topicError: '',
      noteAnchor: 'topic-picker-start'
    })
    syncPageTab(this, tabIndex)
  },
  setCustomTopicText(event) {
    this.setData({ customTopicText: event.detail.value, topicError: '' })
  },
  toggleTopicVote(event) {
    this.setData({ topicVoteDraft: event.detail.value ? ['', ''] : null, topicError: '' })
  },
  setTopicVoteOption(event) {
    const { topicVoteDraft } = this.data
    const index = Number(event.currentTarget.dataset.index)
    if (!topicVoteDraft || (index !== 0 && index !== 1)) return
    const draft = [...topicVoteDraft]
    draft[index] = event.detail.value
    this.setData({ topicVoteDraft: draft, topicError: '' })
  },
  topicVoteOptions() {
    if (!this.data.topicVoteDraft) return null
    const options = this.data.topicVoteDraft.map(option => option.trim())
    if (
      options.some(option => !option || [...option].length > topicVoteOptionLimit) ||
      options[0] === options[1]
    ) {
      this.setData({
        topicError: `请填写两个不同的投票选项，每项 1–${topicVoteOptionLimit} 字。`,
        noteAnchor: 'topic-picker-error'
      })
      return
    }
    return options
  },
  async publishCustomTopic() {
    const { feedProject, todayTopic, customTopicText, topicSaving } = this.data
    const content = customTopicText.trim()
    if (
      !feedProject ||
      !todayTopic?.can_create_custom ||
      !content ||
      topicSaving ||
      !hasCustomTopicQuota(this.data.topicQuota)
    )
      return
    const options = this.topicVoteOptions()
    if (options === undefined) return
    const version = this.feedVersion
    this.setData({ topicSaving: true, topicError: '' })
    try {
      const topic = await api.request(
        projectApi.projectPath(feedProject.id, '/today-topic/custom'),
        'POST',
        { local_date: todayTopic.local_date, content, vote_options: options }
      )
      if (version !== this.feedVersion) return
      this.setData({
        todayTopic: topic,
        topicPickerOpen: false,
        customTopicOpen: false,
        customTopicText: '',
        topicChoices: [],
        topicSelection: -1,
        topicVoteDraft: null,
        topicQuota: null,
        noteAnchor: ''
      })
      this.showTopicVote(topic.vote, todayMedia(this))
      if (topic.can_create_custom) this.loadCustomTopicQuota(version)
    } catch (error) {
      if (version === this.feedVersion) {
        this.setData({ topicError: error.message || '自建话题失败，请重试。' })
        if (error.statusCode === 409 || error.statusCode === 403) {
          await this.loadDrawer()
          if (!this.data.feedOpen || this.data.feedProject?.id !== feedProject.id) return
          if (this.data.topicPickerOpen) this.setData({ topicError: error.message })
          else api.errorToast(error)
        }
      }
    } finally {
      if (version === this.feedVersion) this.setData({ topicSaving: false })
    }
  },
  selectDrawnTopic({ detail: { index } }) {
    const { topicChoices, topicDrawing, topicSaving } = this.data
    if (!topicDrawing && !topicSaving && topicChoices[index])
      this.setData({ topicSelection: index, topicError: '' })
  },
  cancelTodayTopic() {
    if (this.data.topicSaving) return
    this.topicDrawRequest = null
    this.setData({
      topicPickerOpen: false,
      customTopicOpen: false,
      topicDrawing: false,
      topicChoices: [],
      topicSelection: -1,
      topicVoteDraft: null,
      topicError: '',
      noteAnchor: ''
    })
  },
  async publishTodayTopic() {
    const { feedProject, todayTopic, topicChoices, topicSelection, topicDrawing, topicSaving } =
      this.data
    const selected = topicChoices[topicSelection]
    if (!feedProject || !todayTopic?.can_publish || topicDrawing || topicSaving || !selected) return
    const options = this.topicVoteOptions()
    if (options === undefined) return
    const version = this.feedVersion
    this.setData({ topicSaving: true, topicError: '' })
    try {
      const topic = await api.request(
        projectApi.projectPath(feedProject.id, '/today-topic'),
        'PUT',
        {
          local_date: todayTopic.local_date,
          topic_id: selected.id,
          draw_token: selected.draw_token,
          vote_options: options
        }
      )
      if (version !== this.feedVersion) return
      this.setData({
        todayTopic: topic,
        topicPickerOpen: false,
        topicDrawing: false,
        topicChoices: [],
        topicSelection: -1,
        topicVoteDraft: null,
        noteAnchor: ''
      })
      this.showTopicVote(topic.vote, todayMedia(this))
    } catch (error) {
      if (version !== this.feedVersion) return
      if (error.statusCode === 409 || error.statusCode === 403) {
        await this.loadDrawer()
        if (this.data.feedOpen && this.data.feedProject?.id === feedProject.id)
          api.errorToast(error)
        return
      }
      this.setData({ topicError: error.message || '话题发布失败，请重试。' })
    } finally {
      if (version === this.feedVersion) this.setData({ topicSaving: false })
    }
  },
  showTopicVote(vote, media) {
    const ballot = (this.topicBallot = vote)
    let view = null
    if (vote) {
      const total = vote.sides.reduce((count, side) => count + side.count, 0)
      const forCount = vote.sides.find(side => side.side === 'for')?.count || 0
      const forPercent = total ? Math.round((100 * forCount) / total) : 0
      view = {
        ...vote,
        split: total ? forPercent : 50,
        hasVotes: total > 0,
        sides: vote.sides.map(side => ({
          ...side,
          label: side.side === 'for' ? '正方' : '反方',
          percent: side.side === 'for' ? forPercent : total ? 100 - forPercent : 0,
          voters: side.voters.map(person => ({ ...person, avatar: listedAvatar(person, media) }))
        }))
      }
    }
    this.setData({ topicVote: view, topicVoteError: '' })
    view?.sides.forEach((side, sideIndex) =>
      side.voters.forEach((person, index) => {
        if (!person.avatar_url?.startsWith('/images/files/')) return
        cachedDownload(media.thumbnails, person.avatar_url, api.downloadThumbnail)
          .then(path => {
            if (this.topicBallot === ballot && this.data.feedOpen && todayMedia(this) === media) {
              this.setData({ [`topicVote.sides[${sideIndex}].voters[${index}].avatar`]: path })
            }
          })
          .catch(() => {})
      })
    )
  },
  async castTopicVote(event) {
    const side = event.currentTarget.dataset.side
    const { feedProject, todayTopic, topicVote, topicVoting } = this.data
    if (
      !feedProject ||
      !topicVote?.can_vote ||
      topicVoting ||
      side === topicVote.my_side ||
      !topicVote.sides.some(item => item.side === side)
    )
      return
    const version = this.feedVersion
    this.setData({ topicVoting: true, topicVoteError: '' })
    try {
      const vote = await api.request(
        projectApi.projectPath(feedProject.id, '/today-topic/vote'),
        'PUT',
        { local_date: todayTopic.local_date, content: todayTopic.content, side }
      )
      if (version === this.feedVersion) this.showTopicVote(vote, todayMedia(this))
    } catch (error) {
      if (version === this.feedVersion)
        this.setData({ topicVoteError: error.message || '投票失败，请重试。' })
    } finally {
      if (version === this.feedVersion) this.setData({ topicVoting: false })
    }
  }
}

module.exports = { topicActions, topicVoteOptionLimit }
