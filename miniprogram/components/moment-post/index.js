// 作者：DBAA-LCT｜动态卡片交互逻辑
const api = require('../../api/request')
const { SAVED_REACTIONS } = require('../emoji-reactions/options')
const { saveGuideReaction } = require('../../utils/checkin-guide')

Component({
  properties: { post: { type: Object, value: {} }, editable: { type: Boolean, value: false },
    first: { type: Boolean, value: false }, last: { type: Boolean, value: false }, allowLike: { type: Boolean, value: true }, recordMode: Boolean,
    shareable: Boolean, scarfFrame: Boolean },
  data: { reaction: {}, busy: false, expanded: false, previewText: '', actionsOpen: false, actionsAbove: false },
  observers: {
    'post.my_reaction, post.reaction_counts'(mine, counts) {
      if (!this.data.busy) this.setData({ reaction: { mine, counts } })
    },
    'post.content'(value) {
      const content = value || ''
      const preview = Array.from(content.split('\n').slice(0, 6).join('\n')).slice(0, 120).join('')
      this.setData({ previewText: preview === content ? '' : preview.trimEnd() + '…', expanded: false })
    }
  },
  lifetimes: {
    attached() { this.alive = true },
    detached() { this.alive = false }
  },
  pageLifetimes: { hide() { this.closeMenu() } },
  methods: {
    onReactionOpen() {
      this.closeActions()
      this.triggerEvent('menuopen', { id: this.data.post.id })
    },
    async saveReaction({ detail: { key } }) {
      const { post, reaction, recordMode, allowLike, busy } = this.data
      if (recordMode || allowLike === false || busy || !post.id || !SAVED_REACTIONS.some(option => option.key === key)) return
      const emoji = reaction.mine === key ? '' : key
      this.closeActions()
      this.setData({ busy: true })
      try {
        const path = `/checkins/${post.id}/reaction`
        const result = post.guideUserId
          ? saveGuideReaction(post.guideUserId, post.id, emoji)
          : emoji ? await api.request(path, 'PUT', { emoji }) : await api.request(path, 'DELETE')
        if (this.alive === false || this.data.post.id !== post.id) return
        this.setData({ reaction: { mine: result.my_reaction, counts: result.reaction_counts } })
        this.triggerEvent('reactionchange', { id: post.id, ...result })
      } catch (error) {
        if (this.alive !== false && this.data.post.id === post.id) {
          const missingRoute = error.statusCode === 404 && error.message === 'Not Found'
          api.errorToast(missingRoute ? new Error('点赞服务尚未更新，请稍后重试') : error)
        }
      } finally { if (this.alive !== false) this.setData({ busy: false }) }
    },
    closeActions() {
      if (this.data.actionsOpen) this.setData({ actionsOpen: false, actionsAbove: false })
    },
    closeMenu() {
      this.closeActions()
      this.selectComponent?.('.post-reactions')?.closePicker()
    },
    toggleActions() {
      if ((!this.data.editable && !this.data.shareable) || this.data.busy) return
      if (this.data.actionsOpen) return this.closeMenu()
      this.selectComponent?.('.post-reactions')?.closePicker()
      const version = this.menuVersion = (this.menuVersion || 0) + 1
      this.setData({ actionsOpen: true }, () => {
        if (this.alive !== false && this.data.actionsOpen && this.menuVersion === version) {
          this.triggerEvent('menuopen', { id: this.data.post.id, version })
        }
      })
    },
    fitMenuAbove(boundary, version) {
      if (!this.data.actionsOpen || this.menuVersion !== version || this.alive === false) return
      this.createSelectorQuery().select('.post-actions').boundingClientRect(rect => {
        if (rect && rect.bottom > boundary && this.data.actionsOpen && this.menuVersion === version && this.alive !== false) {
          this.setData({ actionsAbove: true })
        }
      }).exec()
    },
    edit() { this.closeMenu(); if (this.data.editable && !this.data.busy) this.triggerEvent('edit', { id: this.data.post.id }) },
    deletePost() { this.closeMenu(); if (this.data.editable && !this.data.busy) this.triggerEvent('deletepost', { id: this.data.post.id }) },
    sharePost() {
      this.closeMenu()
      if (this.data.shareable && !this.data.busy && this.data.post.id) {
        const { id, kind } = this.data.post
        wx.navigateTo({ url: '/pages-projects/share-preview/share-preview?id=' + encodeURIComponent(id) +
          (kind === 'topic' ? '&kind=topic' : '') })
      }
    },
    preview(event) {
      this.closeMenu()
      const index = Number(event.currentTarget.dataset.index)
      const sourceIndex = (this.data.post.previewIndexes || [])[index]
      this.triggerEvent('preview', { id: this.data.post.id, index: Number.isInteger(sourceIndex) ? sourceIndex : index })
    },
    toggleText() { this.closeMenu(); this.setData({ expanded: !this.data.expanded }) }
  }
})
