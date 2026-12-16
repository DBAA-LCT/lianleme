// 作者：DBAA-LCT｜表情选择器交互逻辑
const { selectableEmoji, emojiBase } = require('../../utils/fluent-emoji')
const { group, aliases } = require('./gallery')
const { foldRows } = require('./fold')

const columns = 9
const names = new Map(selectableEmoji.map(item => [emojiBase(item.value), item]))
const searchText = (value, label, group) =>
  [value, emojiBase(value), label, group, aliases[value]].join(' ').toLowerCase()

const gallery = group.emoji.split(' ').map(value => {
  const item = names.get(emojiBase(value))
  const label = item?.label.split(' · ')[0] || value
  return { value, label, search: searchText(value, label, group.label + ' ' + group.search) }
})

function galleryRows(query) {
  const term = query.trim().toLowerCase()
  const matches = term ? gallery.filter(item => item.search.includes(term)) : gallery
  if (!matches.length) return []

  const rows = [{ id: 'title', title: group.label }]
  for (let index = 0; index < matches.length; index += columns) {
    const items = matches.slice(index, index + columns).map(({ value, label }, col) => ({ value, label, col }))
    rows.push({ id: index, items })
  }
  return rows
}

Component({
  properties: {
    selected: String, disabled: Boolean, query: String,
    adjustPosition: { type: Boolean, value: true },
    foldSize: { type: Number, value: 42 },
    height: Number,
    reducedMotion: Boolean
  },
  data: { rows: [], foldStyles: {}, search: '', scrollTop: 0 },
  observers: {
    query(value) { if (this.mounted) this.showResults(value) },
    'height,foldSize,reducedMotion'() { if (this.mounted) this.measureGallery() }
  },
  lifetimes: {
    attached() {
      this.mounted = true
      this.showResults(this.data.query || '')
      this.resizeGallery = () => this.measureGallery()
      if (typeof wx !== 'undefined') wx.onWindowResize?.(this.resizeGallery)
    },
    ready() { this.measureGallery() },
    detached() {
      this.mounted = false
      clearTimeout(this.foldTimer)
      if (typeof wx !== 'undefined') wx.offWindowResize?.(this.resizeGallery)
    }
  },
  methods: {
    keyboardChange(event) { this.triggerEvent('keyboardchange', { height: event.detail.height }) },
    searchInput(event) { this.showResults(event.detail.value) },
    showResults(search) {
      this.scrollPosition = 0
      this.setData({ search, rows: galleryRows(search), foldStyles: {},
        scrollTop: this.data.scrollTop ? 0 : .01 }, () => {
        if (!this.mounted) return
        if (this.viewportHeight) this.refreshFold()
        else this.measureGallery()
      })
    },
    measureGallery() {
      this.createSelectorQuery().select('.gallery').boundingClientRect(rect => {
        if (!this.mounted || !rect?.height) return
        this.viewportHeight = rect.height
        this.refreshFold()
      }).exec()
    },
    onScroll(event) {
      this.scrollPosition = Math.max(0, event.detail.scrollTop)
      if (this.foldTimer != null) return
      this.foldTimer = setTimeout(() => {
        this.foldTimer = null
        if (this.viewportHeight) this.refreshFold()
        else this.measureGallery()
      }, 16)
    },
    refreshFold() {
      if (!this.mounted || !this.viewportHeight) return
      const reduced = this.data.reducedMotion || wx.getAccessibilityInfo?.()?.reduceMotionEnabled
      const size = reduced ? 0 : Math.max(0, Math.min(72, this.data.foldSize))
      const styles = foldRows(this.scrollPosition, this.viewportHeight, this.data.rows.length, size)
      const current = this.data.foldStyles
      if (Object.keys(styles).length !== Object.keys(current).length ||
          Object.keys(styles).some(index => styles[index] !== current[index])) this.setData({ foldStyles: styles })
    },
    pick(event) {
      if (!this.data.disabled) this.triggerEvent('pick', { value: event.currentTarget.dataset.value })
    }
  }
})
