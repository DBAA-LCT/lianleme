// 作者：DBAA-LCT｜动态编辑器交互逻辑
const { editorDelta, editorText, editorImage } = require('../../utils/fluent-emoji')

Component({
  properties: {
    title: { type: String, value: '写随笔' }, content: { type: String, value: '' }, compact: Boolean, todayTopic: String, linkedTopic: Boolean,
    photos: { type: Array, value: [] }, notePrivate: Boolean, privateProject: Boolean, memberProject: Boolean, busy: Boolean, historical: Boolean,
    quickPrivacyMenu: Boolean, pickerHeight: Number, canSubmit: { type: Boolean, value: true }, submitLabel: { type: String, value: '保存' }
  },
  data: { photoItems: [], cursor: -1, focused: false, requestedFocus: false, keyboardHeight: 0, selectingEmoji: false,
    emojiOpen: false, privacyMenuOpen: false, nativeFallback: false },
  lifetimes: {
    attached() {
      this.alive = true
      if (typeof wx === 'undefined') return
      if (wx.canIUse && !wx.canIUse('editor')) this.setData({ nativeFallback: true })
      if (typeof wx.onKeyboardHeightChange === 'function') {
        this.keyboardListener = ({ height }) => {
          if (this.data.focused || this.data.emojiOpen || height === 0) {
            this.keyboardChange({ detail: { height } })
          }
        }
        wx.onKeyboardHeightChange(this.keyboardListener)
      }
    },
    ready() { this.notifySize() },
    detached() {
      this.alive = false
      clearTimeout(this.saveTapTimer)
      this.emojiRequest = (this.emojiRequest || 0) + 1
      if (this.keyboardListener && wx.offKeyboardHeightChange) wx.offKeyboardHeightChange(this.keyboardListener)
    }
  },
  pageLifetimes: {
    show() { this.hidden = false; this.notifySize() },
    resize() { this.notifySize() },
    hide() {
      this.hidden = true
      clearTimeout(this.saveTapTimer)
      this.emojiRequest = (this.emojiRequest || 0) + 1
      this.setKeyboardHeight(0)
      this.setData({ focused: false, requestedFocus: false, selectingEmoji: false, emojiOpen: false, privacyMenuOpen: false })
    }
  },
  observers: {
    todayTopic() { this.notifySize() },
    'busy, privateProject, quickPrivacyMenu'(busy, privateProject, quickPrivacyMenu) {
      if (busy || privateProject || !quickPrivacyMenu) this.closePrivacyMenu()
    },
    content(value) {
      if (this.textValue === value) return
      this.textValue = value
      if (this.context) this.setEditorContents(value)
    },
    photos(value) {
      this.setData({ photoItems: (value || []).map((photo, index) => typeof photo === 'string'
        ? { key: `${index}:${photo}`, path: photo }
        : { ...photo, key: photo.key || `${index}:${photo.url || photo.path}` }) }, () => this.notifySize())
    }
  },
  methods: {
    editorReady() {
      this.createSelectorQuery().select('.rich-input').context(result => {
        if (this.alive === false) return
        this.context = result && result.context
        if (this.context) this.setEditorContents(this.textValue === undefined ? this.data.content : this.textValue)
        else this.setData({ nativeFallback: true })
      }).exec()
    },
    setEditorContents(value) {
      this.context.setContents({
        delta: editorDelta(value),
        fail: () => {
          if (this.alive === false) return
          this.context = null
          this.setData({ nativeFallback: true })
        }
      })
    },
    applyEditorInput(detail) {
      if (this.alive === false || this.data.busy || !detail.delta || !Array.isArray(detail.delta.ops)) return
      const value = editorText(detail.delta)
      if (value.length > 1000) {
        this.setEditorContents(this.textValue === undefined ? this.data.content : this.textValue)
        wx.showToast({ title: '最多输入 1000 个字符', icon: 'none' })
      } else if (value !== this.textValue) {
        this.textValue = value
        this.triggerEvent('input', { value })
      }
    },
    notifySize() {
      if (!this.createSelectorQuery || this.alive === false) return
      const measure = () => {
        if (this.alive === false) return
        this.createSelectorQuery().select('.editor-card').boundingClientRect(rect => {
          if (this.alive === false || !rect || !rect.height || Math.abs(rect.height - (this.measuredHeight || 0)) < 1) return
          this.measuredHeight = rect.height
          this.triggerEvent('layoutchange', { height: rect.height })
        }).exec()
      }
      if (typeof wx !== 'undefined' && typeof wx.nextTick === 'function') wx.nextTick(measure)
      else measure()
    },
    input(event) {
      if (this.data.busy) return
      if (event.detail.delta) return this.applyEditorInput(event.detail)
      if (Number.isInteger(event.detail.cursor) && event.detail.cursor >= 0) this.caret = event.detail.cursor
      this.textValue = event.detail.value
      this.triggerEvent('input', { value: event.detail.value })
    },
    focus(event) {
      if (this.context) this.editorFocusedOnce = true
      // Keep the native focus command separate from the focus state reported by the input.
      if (!this.data.focused) this.setData({ focused: true })
      if (event.detail.height > 0) this.keyboardChange(event)
    },
    blur(event) {
      // Native blur can arrive after a toolbar tap; do not restore its stale caret.
      const { cursor, value } = event.detail
      if (value !== undefined && this.textValue !== undefined && value !== this.textValue) return
      if ((value === undefined || value === this.textValue) && Number.isInteger(cursor) && cursor >= 0) this.caret = cursor
      this.setData({ focused: false, requestedFocus: false })
    },
    keyboardChange(event) {
      const height = event.detail.height
      if (!Number.isFinite(height) || height < 0 || (this.hidden && height > 0)) return
      this.setKeyboardHeight(height)
    },
    setKeyboardHeight(height) {
      if (height === this.data.keyboardHeight) return
      this.setData({ keyboardHeight: height }, () => this.notifySize())
      if (this.data.compact) this.triggerEvent('keyboardchange', { height })
    },
    dismissKeyboard() {
      this.emojiRequest = (this.emojiRequest || 0) + 1
      this.setKeyboardHeight(0)
      this.setData({ focused: false, requestedFocus: false, selectingEmoji: false, emojiOpen: false }, () => this.notifySize())
      if (this.context) this.context.blur()
      if (typeof wx !== 'undefined' && typeof wx.hideKeyboard === 'function') wx.hideKeyboard({ fail() {} })
    },
    toggleEmojiPicker() {
      if (!this.data.busy && !this.data.selectingEmoji) {
        this.setData({ emojiOpen: !this.data.emojiOpen }, () => this.notifySize())
      }
    },
    insertEmoji(event) {
      if (this.data.busy || this.data.selectingEmoji) return
      const { value: emoji } = event.detail || {}
      if (!emoji) return
      if (this.data.emojiOpen) this.setData({ emojiOpen: false }, () => this.notifySize())
      if (this.context) return this.insertEditorEmoji(emoji)
      if (this.data.focused && typeof wx !== 'undefined' && typeof wx.getSelectedTextRange === 'function') {
        const request = this.emojiRequest = (this.emojiRequest || 0) + 1
        this.setData({ selectingEmoji: true })
        const finish = range => {
          if (request !== this.emojiRequest || this.alive === false) return
          this.setData({ selectingEmoji: false })
          if (!this.hidden && !this.data.busy) this.commitEmoji(emoji, range)
        }
        try { wx.getSelectedTextRange({ complete: finish }) } catch (error) { finish() }
      } else this.commitEmoji(emoji)
    },
    insertEditorEmoji(emoji) {
      const request = this.emojiRequest = (this.emojiRequest || 0) + 1
      const context = this.context
      const active = () => request === this.emojiRequest && this.alive !== false && !this.hidden
      this.setData({ selectingEmoji: true })
      const finish = () => { if (active()) this.setData({ selectingEmoji: false }) }
      const update = () => context.getContents({
        success: detail => { if (active()) this.applyEditorInput(detail) },
        complete: finish
      })
      const insertText = () => {
        if (active()) context.insertText({ text: emoji, success: update, fail: finish })
      }
      const src = editorImage(emoji)
      const insert = () => {
        if (!active()) return
        if (src) context.insertImage({ src, alt: emoji, width: '18px', height: '18px', nowrap: true, success: update, fail: insertText })
        else insertText()
      }
      // A newly opened draft has no user caret. Append until the user places one.
      if (!this.editorFocusedOnce && (this.textValue || this.data.content) && typeof context.setSelection === 'function') {
        context.getContents({
          success: ({ delta }) => {
            if (!active()) return
            const length = delta.ops.reduce((sum, op) => sum + (typeof op.insert === 'string' ? op.insert.length : 1), 0)
            context.setSelection({ index: Math.max(0, length - 1), length: 0, complete: insert })
          },
          fail: insert
        })
      } else insert()
    },
    commitEmoji(emoji, range) {
      const value = this.textValue === undefined ? this.data.content : this.textValue
      const selected = range && Number.isInteger(range.start) && Number.isInteger(range.end) && range.start >= 0 && range.end >= range.start
      let position = selected ? Math.min(range.start, value.length) : Number.isInteger(this.caret) && this.caret >= 0 ? Math.min(this.caret, value.length) : value.length
      let end = selected ? Math.min(range.end, value.length) : position
      // Keep a native UTF-16 cursor from splitting an existing emoji.
      if (position > 0 && /[\uD800-\uDBFF]/.test(value[position - 1]) && /[\uDC00-\uDFFF]/.test(value[position] || '')) position--
      if (!selected || range.start === range.end) end = position
      if (end > 0 && /[\uD800-\uDBFF]/.test(value[end - 1]) && /[\uDC00-\uDFFF]/.test(value[end] || '')) end++
      if (value.length - (end - position) + emoji.length > 1000) return wx.showToast({ title: '最多输入 1000 个字符', icon: 'none' })
      this.caret = position + emoji.length
      this.textValue = value.slice(0, position) + emoji + value.slice(end)
      this.triggerEvent('input', { value: this.textValue })
      this.setData({ cursor: this.caret, requestedFocus: true })
    },
    choosePhotos() {
      if (this.data.busy || this.data.photos.length >= 9) return
      this.dismissKeyboard()
      this.triggerEvent('choosephotos')
    },
    previewPhoto(event) {
      if (this.data.busy) return
      const photo = this.data.photoItems[Number(event.currentTarget.dataset.index)]
      if (!photo || !photo.path) return
      this.dismissKeyboard()
      wx.previewImage({ current: photo.path, urls: this.data.photoItems.map(item => item.path).filter(Boolean) })
    },
    removePhoto(event) {
      if (this.data.busy) return
      const index = Number(event.currentTarget.dataset.index)
      if (Number.isInteger(index) && index >= 0 && index < this.data.photos.length) this.triggerEvent('removephoto', { index })
    },
    togglePrivate() { if (!this.data.busy) this.triggerEvent('privatechange') },
    togglePrivacyMenu() {
      if (this.data.busy || this.data.privateProject) return
      this.setData({ privacyMenuOpen: !this.data.privacyMenuOpen })
    },
    closePrivacyMenu() {
      if (this.data.privacyMenuOpen) this.setData({ privacyMenuOpen: false })
    },
    selectPrivacy(event) {
      if (!this.data.privacyMenuOpen || this.data.busy || this.data.privateProject) return
      const notePrivate = event.currentTarget.dataset.private
      this.closePrivacyMenu()
      if (typeof notePrivate === 'boolean' && notePrivate !== this.data.notePrivate) this.togglePrivate()
    },
    onSaveTap() {
      if (!this.data.compact || this.data.busy || this.data.selectingEmoji || !this.data.canSubmit) return
      this.savedFromTap = false
      clearTimeout(this.saveTapTimer)
      // Prefer the native form value, which includes the input method's final text.
      // Some iOS taps while the keyboard is open do not deliver a submit event.
      this.saveTapTimer = setTimeout(() => {
        this.submit()
        this.savedFromTap = true
      }, 250)
    },
    submit(event) {
      clearTimeout(this.saveTapTimer)
      if (this.alive === false || this.hidden || this.savedFromTap ||
          this.data.busy || this.data.selectingEmoji || this.readingEditor || !this.data.canSubmit) return
      if (this.context) {
        this.readingEditor = true
        const active = () => this.alive !== false && !this.hidden && !this.data.busy
        this.context.getContents({
          success: detail => {
            if (!active()) return
            const value = editorText(detail.delta)
            if (value.length <= 1000) this.submitContent(value)
            else this.applyEditorInput(detail)
          },
          fail: () => {
            if (active()) wx.showToast({ title: '文字尚未同步，请重试', icon: 'none' })
          },
          complete: () => { this.readingEditor = false }
        })
        return
      }
      const nativeValue = event && event.detail && event.detail.value && event.detail.value.content
      const value = typeof nativeValue === 'string' ? nativeValue : this.textValue === undefined ? this.data.content : this.textValue
      this.submitContent(value)
    },
    submitContent(value) {
      this.textValue = value
      this.dismissKeyboard()
      this.triggerEvent('input', { value })
      this.triggerEvent('submit', { value })
    }
  }
})
