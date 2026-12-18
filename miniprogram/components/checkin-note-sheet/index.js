// 作者：DBAA-LCT｜打卡随笔面板交互逻辑
const projectApi = require('../../api/project-paths')
const api = require('../../api/request')
const { checkinPath, getPost } = require('../../api/checkins')
const { editorBodyHeight } = require('../../utils/editor-layout')
const drafts = require('../../storage/note-drafts')
const { ownTodayCheckin, topicNotePath, topicNoteDraftKey } = require('../../utils/today-posts')
const { beijingTodayKey } = require('../../utils/habit-calendar')
const { showsTodayTopic } = require('../../utils/topic-preference')
const { socialEnabled } = require('../../utils/social-mode')
const { guideProject, readCheckinGuide, saveCheckinGuide } = require('../../utils/checkin-guide')

Component({
  properties: {
    checkinId: String,
    todayProjectId: String,
    guideUserId: String,
    topicReply: { type: Object, value: null },
    quickPrivacyMenu: Boolean
  },
  data: {
    loading: true, loadError: '', post: null, todayTopic: '',
    content: '', photos: [], notePrivate: false, saving: false, keyboardHeight: 0, bodyHeight: 0, pickerHeight: 0,
    draftNotice: '', draftConflict: false, closing: false
  },
  lifetimes: {
    attached() {
      this.windowInfo = wx.getWindowInfo?.()
      return this.load()
    },
    detached() { this.persistDraft(); this.unloaded = true }
  },
  pageLifetimes: {
    hide() { this.persistDraft(); this.onKeyboardChange({ detail: { height: 0 } }) },
    resize() {
      const next = wx.getWindowInfo?.()
      const { keyboardHeight } = this.data
      if (next && (!keyboardHeight || next.windowWidth !== this.windowInfo?.windowWidth)) {
        this.windowInfo = next
      }
      this.onKeyboardChange({ detail: { height: keyboardHeight } })
    }
  },
  methods: {
    draftKey() {
      const topic = this.data.topicReply
      return topic ? topicNoteDraftKey(topic.project_id, topic.local_date) : this.data.checkinId
    },
    async close() {
      if (this.data.saving || this.data.closing || this.photoPickerOpen) return
      this.setData({ closing: true })
      this.selectComponent('#checkin-note-editor')?.dismissKeyboard()
      try {
        if (this.photoPersistence) await this.photoPersistence
        if (this.unloaded || !this.currentSession()) return
        const saved = this.persistDraft()
        if (this.draftDirty && !saved && !this.data.draftConflict) {
          wx.showToast({ title: '草稿未能保存，请保持页面打开后重试', icon: 'none' })
          return
        }
        if (saved) wx.showToast({ title: this.photoWarning() || '草稿已保留，下次可继续编辑', icon: 'none' })
        this.triggerEvent('close')
      } finally {
        if (!this.unloaded) this.setData({ closing: false })
      }
    },
    currentSession() {
      const app = getApp()
      return !app.accountClosed && app.sessionVersion === this.sessionVersion
        && (!this.draftUserId || !app.globalData?.user?.id || app.globalData.user.id === this.draftUserId)
    },
    draftValue() {
      return { content: this.data.content, photos: this.data.photos, notePrivate: this.data.notePrivate,
        baseSignature: this.baseSignature, baseRevision: this.data.post?.note_revision, postDeleted: !!this.data.post?.post_deleted }
    },
    photoWarning() {
      if (this.data.photos.some(photo => photo.missing)) return '有草稿照片已失效，请移除后重新选择'
      if (this.data.photos.some(photo => !photo.url && !photo.persisted)) return '文字已保留，临时照片可能失效，请尽快保存'
      return ''
    },
    persistDraft() {
      if (!this.data.post || this.savedComplete || !this.currentSession() || this.data.draftConflict) return false
      const value = this.draftValue()
      this.draftDirty = drafts.draftSignature(value) !== this.baseSignature
      if (!this.draftDirty) {
        drafts.clearNoteDraft(this.draftUserId, this.draftKey())
        return false
      }
      const saved = drafts.writeNoteDraft(this.draftUserId, this.draftKey(), value)
      if (!this.unloaded) this.setData({ draftNotice: !saved ? '草稿暂未保存，请勿关闭页面。' : this.photoWarning() })
      return saved
    },
    async restoreDraft() {
      const draft = this.pendingDraft
      if (!draft || !this.currentSession()) return
      const photos = await drafts.readablePhotos(draft.photos)
      if (this.unloaded || !this.currentSession()) return
      this.pendingDraft = null
      const keepPrivate = this.data.draftConflict && this.data.post.note_private
      this.setData({ content: draft.content, photos, notePrivate: !socialEnabled() || !!(draft.notePrivate || keepPrivate), draftConflict: false,
        bodyHeight: this.fitBody(photos.length, 0) })
      this.persistDraft()
      this.setData({ draftNotice: this.photoWarning() || '已恢复上次未保存的草稿' })
    },
    discardDraft() {
      this.pendingDraft = null
      drafts.clearNoteDraft(this.draftUserId, this.draftKey())
      this.setData({ draftConflict: false, draftNotice: '' })
    },
    noop() {},
    onKeyboardChange(event) {
      const height = event.detail.height
      const bodyHeight = this.fitBody(this.data.photos.length, height)
      this.setData({ keyboardHeight: height, bodyHeight, pickerHeight: height ? Math.max(64, bodyHeight - 112) : 0 })
    },
    onEditorLayout(event) {
      if (this.data.keyboardHeight) return
      this.measuredHeight = event.detail.height
      this.setData({ bodyHeight: this.fitBody(this.data.photos.length, 0) })
    },
    fitBody(photoCount, keyboardHeight) {
      return editorBodyHeight(this.windowInfo, photoCount, this.measuredHeight, keyboardHeight)
    },
    async readPost() {
      const topic = this.data.topicReply
      if (topic) {
        const post = await api.request(topicNotePath(topic.project_id))
        if (post.local_date !== topic.local_date || (!post.id && post.topic?.content !== topic.content)) {
          throw new Error('当前话题已变更，请重新打开今日随笔')
        }
        return post
      }
      if (this.data.guideUserId) {
        const record = readCheckinGuide(this.data.guideUserId)?.record
        if (record?.id !== this.data.checkinId) throw new Error('找不到这条示例打卡')
        return { ...record, project_title: guideProject.title }
      }
      try {
        return await getPost(this.data.checkinId)
      } catch (error) {
        const projectId = this.data.todayProjectId || (this.reloadingConflict && this.data.post?.project_id)
        if (error.statusCode !== 404 || !projectId) throw error
        const projects = await api.request(projectApi.collection)
        const project = projects.find(item => item.id === projectId)
        const record = ownTodayCheckin(project, this.data.checkinId)
        if (!record) throw error
        return { ...record, project_id: project.id, project_title: project.title, private_project: project.visibility === 'private',
          member_project: project.visibility === 'friends' }
      }
    },
    async loadTodayTopic(post, loadVersion) {
      if (this.data.topicReply || post.topic || !showsTodayTopic()) return
      const date = beijingTodayKey()
      if (this.data.guideUserId || post.private_project || !post.project_id || post.local_date !== date) return
      try {
        const topic = await api.request(projectApi.projectPath(post.project_id, '/today-topic'))
        if (!this.unloaded && this.loadVersion === loadVersion && this.currentSession() &&
            topic?.local_date === date && beijingTodayKey() === date) {
          this.setData({ todayTopic: topic.content || '' })
        }
      } catch (_) {
        // A missing or unavailable topic should never block editing the note.
      }
    },
    async load() {
      const loadVersion = this.loadVersion = (this.loadVersion || 0) + 1
      if (!this.data.checkinId && !this.data.topicReply) {
        this.setData({ loading: false, loadError: '找不到这条随笔' })
        return
      }
      this.setData({ loading: true, loadError: '', todayTopic: '' })
      try {
        const app = getApp()
        this.sessionVersion = app.sessionVersion
        if (this.data.guideUserId) this.draftUserId = this.data.guideUserId
        else {
          await app.ensureLogin()
          const user = app.getProfile ? await app.getProfile() : app.globalData?.user
          this.draftUserId = user?.id
        }
        // 个人模式下随笔一律仅自己可见：把旧的好友/公开待办也按私密面板展示，隐藏可见范围切换。
        const raw = await this.readPost()
        const post = socialEnabled() ? raw : { ...raw, private_project: true, member_project: false, note_private: true }
        if (this.unloaded || !this.currentSession()) return
        this.baseSignature = drafts.postSignature(post)
        const storedDraft = drafts.readNoteDraft(this.draftUserId, this.draftKey())
        if (post.post_deleted && storedDraft && !storedDraft.postDeleted && !this.reloadingConflict) drafts.clearNoteDraft(this.draftUserId, this.draftKey())
        const photos = this.data.guideUserId
          ? await drafts.readablePhotos((post.photos || []).map(photo => ({ ...photo, persisted: false })))
          : post.image_urls.map((url, index) => ({ key: index + ':' + url, url, path: '' }))
        if (this.unloaded || !this.currentSession()) return
        this.setData({ post, content: post.content, photos, notePrivate: !!post.note_private, loading: false, draftConflict: false, draftNotice: '',
          todayTopic: post.topic?.content || '',
          bodyHeight: this.fitBody(photos.length, 0) })
        const topicRequest = this.loadTodayTopic(post, loadVersion)
        this.pendingDraft = drafts.readNoteDraft(this.draftUserId, this.draftKey())
        if (this.pendingDraft) {
          if (this.pendingDraft.baseSignature === this.baseSignature &&
              (!this.pendingDraft.baseRevision || this.pendingDraft.baseRevision === post.note_revision)) await this.restoreDraft()
          else this.setData({ draftConflict: true, draftNotice: '这条随笔已更新。是否恢复本机草稿继续编辑？' })
        }
        this.reloadingConflict = false
        const imageRequests = this.data.photos.filter(photo => photo.url).map(async photo => {
          try {
            const path = await api.downloadImage(photo.url)
            if (!this.unloaded) this.setData({ photos: this.data.photos.map(item => item.key === photo.key ? { ...item, path } : item) })
          } catch (_) {
            // Keep the original URL when a preview cannot be downloaded.
          }
        })
        await Promise.all([topicRequest, ...imageRequests])
      } catch (error) {
        if (error.statusCode === 404) drafts.clearNoteDraft(this.draftUserId, this.draftKey())
        if (!this.unloaded) {
          const loadError = error.statusCode === 405 ? '当前服务暂不支持编辑随笔，请稍后再试。' : error.message || '随笔加载失败'
          this.setData({ loading: false, loadError })
        }
      }
    },
    setContent(event) { this.setData({ content: event.detail.value }); this.persistDraft() },
    togglePrivate() {
      if (!socialEnabled()) return
      this.setData({ notePrivate: !this.data.notePrivate })
      this.persistDraft()
    },
    choosePhotos() {
      const remaining = 9 - this.data.photos.length
      if (this.photoPickerOpen || this.data.saving || remaining < 1) return
      this.photoPickerOpen = true
      wx.chooseMedia({
        count: remaining, mediaType: ['image'], sourceType: ['album', 'camera'],
        success: ({ tempFiles }) => {
          const selected = tempFiles.slice(0, remaining).map((file, index) => ({
            key: Date.now() + ':' + index, path: file.tempFilePath, url: ''
          }))
          if (this.unloaded || !this.currentSession()) return
          this.setData({ photos: this.data.photos.concat(selected) })
          this.persistDraft()
          this.photoPersistence = Promise.all([this.photoPersistence, Promise.all(selected.map(drafts.persistPhoto))]).then(([, photos]) => {
            if (!this.currentSession() || this.savedComplete) { drafts.removeDraftFiles(photos); return }
            const byKey = new Map(photos.map(photo => [photo.key, photo]))
            const retained = this.data.photos.map(photo => byKey.get(photo.key) || photo)
            drafts.removeDraftFiles(photos, retained)
            if (this.unloaded) this.data.photos = retained
            else this.setData({ photos: retained })
            this.persistDraft()
          })
        },
        fail: error => {
          if (!this.unloaded && this.currentSession() && !/cancel/i.test(error?.errMsg)) {
            wx.showToast({ title: '无法读取所选图片，请重新选择', icon: 'none' })
          }
        },
        complete: () => { this.photoPickerOpen = false }
      })
    },
    removePhoto(event) {
      if (!this.data.saving) {
        const removed = this.data.photos[event.detail.index]
        this.setData({ photos: this.data.photos.filter((_, index) => index !== event.detail.index) })
        this.persistDraft()
        // Also clean files that could not be recorded when storage was full.
        drafts.removeDraftFiles(removed ? [removed] : [], this.data.photos)
      }
    },
    saveGuideNote(content, notePrivate) {
      const userId = this.data.guideUserId
      const progress = readCheckinGuide(userId)
      const record = progress?.record
      if (record?.id !== this.data.checkinId || record.created_at !== this.data.post.created_at) {
        throw new Error('示例打卡已变化，请重新打开随笔')
      }
      const savedPaths = new Set((record.photos || []).filter(photo => photo.persisted).map(photo => photo.path))
      const photos = this.data.photos.map(photo => ({ ...photo, persisted: photo.persisted || savedPaths.has(photo.path) }))
      if (photos.some(photo => !photo.persisted)) throw new Error('示例照片未能保存到本机，请重试或移除照片')
      saveCheckinGuide(userId, { ...progress, record: { ...record, content, photos, note_private: notePrivate,
        image_urls: photos.map(photo => photo.path), post_deleted: false } })
      drafts.removeDraftFiles(record.photos, photos)
      return photos
    },
    async uploadPhoto(path) {
      try {
        return await api.upload(path)
      } catch (error) {
        const canRetry = error.statusCode === 415 ||
          (error.statusCode === 413 && error.message === '图片不能超过 5 MB')
        if (!canRetry || typeof wx.compressImage !== 'function' || !this.currentSession()) throw error
        const info = typeof wx.getImageInfo === 'function' && await new Promise((resolve, reject) => {
          wx.getImageInfo({ src: path, success: resolve, fail: reject })
        }).catch(() => null)
        const longestSide = Math.max(info?.width || 0, info?.height || 0)
        const resize = longestSide > 1 ? {
          [info.width >= info.height ? 'compressedWidth' : 'compressedHeight']:
            Math.min(2000, Math.round(longestSide * 0.8))
        } : {}
        if (!this.currentSession()) throw error
        const compressedPath = await new Promise((resolve, reject) => wx.compressImage({
          src: path, quality: 85, ...resize, success: result => resolve(result.tempFilePath), fail: reject
        })).catch(() => { throw error })
        if (!compressedPath || compressedPath === path || !this.currentSession()) throw error
        return api.upload(compressedPath)
      }
    },
    async save(event) {
      if (this.data.saving || this.data.closing || !this.data.post || this.photoPickerOpen || this.data.draftConflict) return
      const content = event.detail.value
      const notePrivate = socialEnabled() ? this.data.notePrivate : true
      this.setData({ saving: true, content })
      this.persistDraft()
      try {
        await this.photoPersistence
        if (!this.currentSession()) return
        if (this.data.photos.some(photo => photo.missing)) throw new Error('有草稿照片已失效，请移除后重新选择')
        let guidePhotos
        let savedNoteId = this.data.checkinId
        if (this.data.guideUserId) guidePhotos = this.saveGuideNote(content, notePrivate)
        else {
          const imageUrls = []
          for (const photo of this.data.photos) {
            const url = photo.url || await this.uploadPhoto(photo.path)
            if (!this.currentSession()) return
            imageUrls.push(url)
            if (!photo.url && !this.unloaded) {
              this.setData({ photos: this.data.photos.map(item => item.key === photo.key ? { ...item, url } : item) })
              this.persistDraft()
            }
          }
          const topic = this.data.topicReply
          const path = topic ? topicNotePath(topic.project_id) : checkinPath(this.data.checkinId)
          const saved = await api.request(path, 'PATCH', {
            content, image_urls: imageUrls, note_private: notePrivate,
            ...(!topic && this.data.post.werun_steps != null ? { steps_with_note: true } : {}),
            ...(topic ? { topic: this.data.post.topic } : {}),
            ...(this.data.post.note_revision ? { expected_note_revision: this.data.post.note_revision } : {})
          })
          if (topic) savedNoteId = saved.id
        }
        this.savedComplete = true
        drafts.clearNoteDraft(this.draftUserId, this.draftKey(), guidePhotos)
        drafts.removeDraftFiles(this.data.photos, guidePhotos)
        if (this.unloaded) return
        wx.showToast({ title: '随笔已保存', icon: 'success' })
        this.triggerEvent('saved', { id: savedNoteId })
      } catch (error) {
        if (this.unloaded || !this.currentSession()) return
        if (error.code === 'NOTE_CONFLICT') {
          const saved = this.persistDraft()
          if (this.draftDirty && !saved) return api.errorToast(new Error('随笔已更新，本机草稿未能保存，请保持页面打开后重试'))
          this.reloadingConflict = true
          await this.load()
        } else api.errorToast(error)
      } finally {
        if (!this.unloaded) this.setData({ saving: false })
      }
    }
  }
})
