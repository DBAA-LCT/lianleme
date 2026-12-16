// 作者：DBAA-LCT｜动态列表逻辑
const projectApi = require('../../api/project-paths')
const { HOME_TAB_PATH, tabIndexFor, syncPageTab } = require('../../utils/tab-gestures')
const api = require('../../api/request')
const { beijingTodayKey } = require('../../utils/habit-calendar')
const { includePlanToday } = require('../../api/schedule')
const {
  todayMedia,
  loadTodayPosts,
  ownTodayCheckin,
  ownTodayNote,
  topicNotePath,
  topicNoteDraftKey
} = require('../../utils/today-posts')
const { cachedDownload, observeVisibleMedia } = require('../../storage/media-cache')
const { validShareId } = require('../../utils/shared-note')
const { showsTodayTopic } = require('../../utils/topic-preference')
const { readCheckinGuide, saveCheckinGuide, guidePosts } = require('../../utils/checkin-guide')
const { topicActions, topicVoteOptionLimit } = require('./topic-actions')

const tabIndex = tabIndexFor(HOME_TAB_PATH)
function ownTopicCheckin(project) {
  const records = project?.my_checkins?.length ? project.my_checkins : [project?.my_checkin]
  return ownTodayNote({ my_checkins: records.filter(record => record && !record.skipped) })
}
const feedMethods = {
  openFeed(event) {
    const project = this.data.projects.find(item => item.id === event.detail.id)
    if (!project || this.data.feedOpen || this.data.sharedNote || this.data.undoing) return
    this.setData({
      feedOpen: true,
      feedProject: project,
      feedPosts: [],
      feedLoading: true,
      feedError: false
    })
    syncPageTab(this, tabIndex)
    return this.loadDrawer()
  },
  closeFeed() {
    this.drawerObserver?.disconnect()
    this.topicDrawRequest = null
    this.topicBallot = null
    this.feedVersion = (this.feedVersion || 0) + 1
    this.pendingNoteId = ''
    this.setData(
      {
        feedOpen: false,
        feedProject: null,
        feedPosts: [],
        feedLoading: false,
        feedError: false,
        sharedNote: false,
        sharedTarget: null,
        sharedTopic: '',
        sharedUnavailable: '',
        sharedJoining: false,
        noteAnchor: '',
        todayTopic: null,
        topicDrawing: false,
        topicChoices: [],
        topicSelection: -1,
        topicSaving: false,
        topicError: '',
        topicPickerOpen: false,
        topicVote: null,
        topicVoting: false,
        topicVoteError: '',
        topicVoteDraft: null,
        topicQuota: null,
        customTopicOpen: false,
        customTopicText: '',
        canWriteTopicNote: false,
        canShareTopicNote: false,
        ownTopicNoteQuestion: ''
      },
      () => syncPageTab(this, tabIndex)
    )
  },
  async loadDrawer() {
    this.drawerObserver?.disconnect()
    const version = (this.feedVersion = (this.feedVersion || 0) + 1)
    const { sharedNote } = this.data
    let project = this.data.projects.find(item => item.id === this.data.feedProject?.id)
    if (!sharedNote && !project) {
      this.closeFeed()
      return
    }
    if (!sharedNote && project.isGuide) {
      try {
        let guide = readCheckinGuide(this.guideUser.id)
        if (guide.stage === 'checked')
          guide = saveCheckinGuide(this.guideUser.id, { ...guide, stage: 'viewed' })
        this.setData({
          guide,
          feedProject: project,
          feedPosts: guidePosts(guide, this.guideUser),
          feedLoading: false,
          feedError: false
        })
      } catch (error) {
        this.setData({ feedLoading: false, feedError: true })
        api.errorToast(error)
      }
      return
    }
    const showSharedDrawer = patch => {
      this.setData({ feedOpen: true, ...patch })
      syncPageTab(this, tabIndex)
    }
    this.setData({ feedLoading: true, feedError: false, sharedUnavailable: '' })
    try {
      let target = this.data.sharedTarget
      if (sharedNote) {
        if (!validShareId(this.sharedNoteId)) {
          showSharedDrawer({
            feedLoading: false,
            sharedUnavailable: '分享链接不完整，请向朋友重新获取。'
          })
          return
        }
        if (!target) {
          await getApp().ensureLogin()
          if (version !== this.feedVersion) return
          const sharePath = '/shares/' + this.sharedNoteId
          try {
            target = await api.request(sharePath + '/open', 'POST')
          } catch (error) {
            if (error.statusCode !== 404 || error.message !== 'Not Found') throw error
            if (version !== this.feedVersion) return
            const share = await api.request(sharePath)
            if (version !== this.feedVersion) return
            target = share.joins_project
              ? await api.request(sharePath + '/join', 'POST')
              : { project_id: share.project_id, title: share.title, joined: false }
            if (share.topic) target = { ...target, shared_topic: share.topic }
          }
          if (version !== this.feedVersion) {
            if (target.joined && this.visible && !this.data.feedOpen) this.load()
            return
          }
          this.setData({ sharedTarget: target })
          if (target.joined && this.visible) this.load()
        }
        project = this.data.projects.find(item => item.id === target.project_id) || {
          id: target.project_id,
          title: target.title
        }
        showSharedDrawer({ feedProject: project })
      } else this.setData({ feedProject: project })
      const day = beijingTodayKey()
      const media = todayMedia(this)
      const includeTopic = showsTodayTopic()
      const [posts, topic] = await Promise.all([
        loadTodayPosts(project, day, media, includeTopic),
        includeTopic
          ? api.request(projectApi.projectPath(project.id, '/today-topic')).catch(() => null)
          : null
      ])
      if (version === this.feedVersion && media === todayMedia(this)) {
        const pasted = posts.find(post => post.id === this.pendingNoteId)
        this.pendingNoteId = ''
        const todayTopic = topic?.local_date === day ? topic : null
        const keepSelection = todayTopic?.can_publish && this.data.todayTopic?.local_date === day
        const ownTopicNote = posts.find(post => post.kind === 'topic' && post.isTodayMine)
        const hasTopicCheckin = !!ownTopicCheckin(project)
        this.setData(
          {
            feedPosts: posts,
            sharedTopic: includeTopic ? this.data.sharedTarget?.shared_topic || '' : '',
            canWriteTopicNote: hasTopicCheckin || !!ownTopicNote,
            canShareTopicNote: hasTopicCheckin,
            ownTopicNoteQuestion: ownTopicNote?.topic?.content || '',
            feedLoading: false,
            noteAnchor: '',
            todayTopic,
            topicDrawing: false,
            topicSaving: false,
            topicVoting: false,
            ...(!keepSelection
              ? {
                  topicPickerOpen: false,
                  customTopicOpen: false,
                  topicChoices: [],
                  topicSelection: -1,
                  topicVoteDraft: null,
                  topicError: ''
                }
              : {})
          },
          () => {
            if (version !== this.feedVersion || media !== todayMedia(this)) return
            if (pasted) this.setData({ noteAnchor: 'note-' + pasted.id })
            this.showTopicVote(todayTopic?.vote, media)
            if (todayTopic?.can_create_custom) this.loadCustomTopicQuota(version)
            this.drawerObserver = observeVisibleMedia(
              this,
              '.drawer-note',
              posts.length,
              index => {
                this.loadDrawerMedia(posts[index], index, version, media)
              },
              '.drawer-scroll'
            )
          }
        )
      }
    } catch (error) {
      if (version !== this.feedVersion) return
      if (sharedNote && error.statusCode === 404 && error.message !== 'Not Found') {
        showSharedDrawer({
          feedLoading: false,
          feedProject: null,
          feedPosts: [],
          sharedUnavailable: '这份分享已不可用，请向朋友重新获取。'
        })
      } else if (sharedNote) showSharedDrawer({ feedLoading: false, feedError: true })
      else this.setData({ feedLoading: false, feedError: true })
    }
  },
  loadDrawerMedia(post, index, version, media) {
    const current = () =>
      version === this.feedVersion &&
      todayMedia(this) === media &&
      this.data.feedPosts[index]?.id === post.id
    if (!current()) return
    const load = (url, field) => {
      cachedDownload(media.thumbnails, url, api.downloadThumbnail)
        .then(path => {
          if (current()) this.setData({ [`feedPosts[${index}].${field}`]: path })
        })
        .catch(() => {})
    }
    const avatar = post.user.avatar_url
    if (avatar?.startsWith('/images/files/') && media.thumbnails.get(avatar) !== post.avatar)
      load(avatar, 'avatar')
    post.image_urls.forEach((url, i) => {
      if (!post.thumbnailPaths[i]) load(url, `thumbnailPaths[${i}]`)
    })
  },
  ...topicActions,
  async goToSharedProject() {
    const { sharedTarget: target, sharedJoining } = this.data
    if (!target || sharedJoining) return
    this.setData({ sharedJoining: true })
    try {
      if (!target.joined && target.can_join) {
        await api.request('/shares/' + this.sharedNoteId + '/join', 'POST')
      } else if (
        !target.joined &&
        !this.data.projects.some(item => item.id === target.project_id)
      ) {
        await api.request(projectApi.projectPath(target.project_id, '/favorite'), 'POST')
      }
      await includePlanToday(target.project_id)
      if (this.unloaded || this.data.sharedTarget !== target) return
      getApp().globalData.joinedProjectId = target.project_id
      this.closeFeed()
      return this.load()
    } catch (error) {
      if (!this.unloaded && this.data.sharedTarget === target) api.errorToast(error)
    } finally {
      if (!this.unloaded && this.data.sharedTarget === target)
        this.setData({ sharedJoining: false })
    }
  },
  closeDrawerMenus(event) {
    const activePost = event?.detail?.id
    this.selectAllComponents('.drawer-post').forEach(post => {
      if (!activePost || post.data.post.id !== activePost) post.closeMenu()
    })
  },
  onDrawerReaction(event) {
    this.setData({
      feedPosts: this.data.feedPosts.map(post =>
        post.id === event.detail.id ? { ...post, ...event.detail } : post
      )
    })
  },
  onDrawerEdit(event) {
    const project = this.data.feedProject
    const post = this.data.feedPosts.find(
      item => item.id === event.detail.id && item.kind === 'topic' && item.isTodayMine
    )
    if (post && project)
      return this.openNoteEditor(project, null, { ...post.topic, project_id: project.id })
    const checkin = ownTodayCheckin(project, event.detail.id)
    if (checkin) this.openNoteEditor(project, checkin)
  },
  async onDrawerPreview(event) {
    const post = this.data.feedPosts.find(item => item.id === event.detail.id)
    if (this.data.feedProject?.isGuide && post?.previewImages.length) {
      wx.previewImage({ urls: post.previewImages, current: post.previewImages[event.detail.index] })
      return
    }
    if (!post?.image_urls.length) return
    const media = todayMedia(this)
    const version = this.feedVersion
    const request = (this.drawerPreviewRequest = {})
    const current = () =>
      this.drawerPreviewRequest === request &&
      version === this.feedVersion &&
      todayMedia(this) === media
    try {
      const urls = await Promise.all(
        post.image_urls.map(url => cachedDownload(media.originals, url, api.downloadImage))
      )
      if (current()) wx.previewImage({ current: urls[event.detail.index || 0], urls })
    } catch (error) {
      if (current()) api.errorToast(error)
    }
  },
  onDrawerDelete(event) {
    const id = event.detail.id
    const project = this.data.feedProject
    const topicPost = this.data.feedPosts.find(
      item => item.id === id && item.kind === 'topic' && item.isTodayMine
    )
    if (!project || this.data.deletingPostId || !(topicPost || ownTodayCheckin(project, id))) return
    wx.showModal({
      title: '删除这条随笔？',
      content: '随笔及附带的照片将被删除，当天的打卡记录会保留。',
      confirmText: '删除',
      confirmColor: '#A33838',
      success: async ({ confirm }) => {
        if (
          !confirm ||
          this.data.deletingPostId ||
          this.data.feedProject?.id !== project.id ||
          !(topicPost
            ? this.data.feedPosts.some(post => post.id === id && post.isTodayMine)
            : ownTodayCheckin(this.data.feedProject, id))
        )
          return
        this.setData({ deletingPostId: id })
        try {
          if (topicPost) {
            const query =
              '?day=' +
              encodeURIComponent(topicPost.local_date) +
              '&note_id=' +
              encodeURIComponent(id)
            await api.request(topicNotePath(project.id) + query, 'DELETE')
          } else if (this.data.feedProject?.isGuide) {
            const guide = readCheckinGuide(this.guideUser.id)
            const record = {
              ...guide.record,
              content: '',
              image_urls: [],
              photos: [],
              note_private: false,
              post_deleted: true
            }
            saveCheckinGuide(this.guideUser.id, { ...guide, record })
            require('../../storage/note-drafts').removeDraftFiles(guide.record.photos)
          } else await api.request('/checkins/' + encodeURIComponent(id) + '/post', 'DELETE')
          const draftKey = topicPost ? topicNoteDraftKey(project.id, topicPost.local_date) : id
          require('../../storage/note-drafts').clearNoteDraft(
            getApp().globalData?.user?.id,
            draftKey
          )
          if (this.visible) {
            await this.load()
            if (this.data.feedOpen) await this.loadDrawer()
          }
        } catch (error) {
          api.errorToast(error)
        } finally {
          this.setData({ deletingPostId: '' })
        }
      }
    })
  }
}

module.exports = { feedMethods, ownTopicCheckin, topicVoteOptionLimit }
