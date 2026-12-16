// 作者：DBAA-LCT｜历史动态逻辑
const api = require('../api/request')

function editablePost(page, event) {
  if (page.data.deletingPostId || page.data.noteEditor) return null
  return page.data.dayPosts.find(post => post.id === event.detail.id && !post.recordOnly)
}

const historyPostActions = {
  onMomentEdit(event) {
    const post = editablePost(this, event)
    if (!post) return
    this.setData({ noteEditor: { id: post.id, date: this.data.selectedDate } }, () =>
      this.getTabBar?.()?.setData({ hidden: true })
    )
  },
  closeNoteEditor() {
    this.setData({ noteEditor: null }, () => this.getTabBar?.()?.setData({ hidden: false }))
  },
  onNoteSaved() {
    const editor = this.data.noteEditor
    if (!editor) return
    this.closeNoteEditor()
    if (this.dayCache) delete this.dayCache[editor.date]
    if (this.visible !== false && this.data.selectedDate === editor.date)
      return this.loadDayPosts(editor.date)
  },
  onMomentDelete(event) {
    const post = editablePost(this, event)
    if (!post) return
    const date = this.data.selectedDate
    wx.showModal({
      title: '删除这条随笔？',
      content: '随笔及附带的照片将被删除，当天的打卡记录会保留。',
      confirmText: '删除',
      confirmColor: '#A33838',
      success: async ({ confirm }) => {
        if (!confirm || this.data.deletingPostId) return
        this.setData({ deletingPostId: post.id })
        try {
          await api.request('/checkins/' + encodeURIComponent(post.id) + '/post', 'DELETE')
          require('../storage/note-drafts').clearNoteDraft(getApp().globalData?.user?.id, post.id)
          if (this.dayCache) delete this.dayCache[date]
          if (this.visible !== false && this.data.selectedDate === date)
            await this.loadDayPosts(date)
          wx.showToast({ title: '随笔已删除，打卡已保留', icon: 'none' })
        } catch (error) {
          api.errorToast(error)
        } finally {
          this.setData({ deletingPostId: '' })
        }
      }
    })
  }
}

module.exports = { historyPostActions }
