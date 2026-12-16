// 作者：DBAA-LCT｜导航排序交互逻辑
const { readTabLayout, saveTabLayout, visibleTabs, dockTabs } = require('../../utils/tab-layout')
const { lightImpact } = require('../../utils/haptics')

function touchY(touch) {
  return touch?.clientY ?? touch?.pageY
}

function groupedTabs(layout) {
  const tabs = visibleTabs(layout)
  const dock = dockTabs(tabs)
  const hasStatistics = dock.some(tab => tab.id === 'statistics')
  return [...dock.map(tab => ({ ...tab, dockEnabled: true })),
    ...tabs.filter(tab => !tab.dockEnabled && !(hasStatistics && tab.id === 'projectStatistics'))]
}

function transferTab(layout, id, toDock) {
  if (id === 'projectStatistics') id = 'statistics'
  let dockIds = (layout.dockIds || []).filter(key => key !== id)
  if (toDock) dockIds.push(id)
  const candidate = { ...layout, dockIds }
  const count = dockTabs(visibleTabs(candidate)).length
  return count >= 2 && count <= 5 ? candidate : layout
}

Page({
  data: { layout: { order: [] }, tabs: [], previewTabs: [], dockCount: 0, sort: null, selectedId: 'today', statisticsExpanded: false },
  onShow() { this.showLayout(readTabLayout()) },
  onHide() { this.cancelSort() },
  changeExpandMode(event) {
    const mode = ['button', 'swipe'][Number(event.detail.value)]
    if (mode === 'button' || mode === 'swipe') this.updateLayout({ ...this.data.layout, expandMode: mode })
  },
  showLayout(layout) {
    const tabs = groupedTabs(layout)
    this.drag = null
    this.setData({ layout, tabs, previewTabs: visibleTabs(layout), dockCount: tabs.filter(tab => tab.dockEnabled).length,
      hasDockStatistics: tabs.some(tab => tab.dockEnabled && tab.id === 'statistics'), sort: null })
  },
  startSort(event) {
    if (this.drag || event.touches.length !== 1) return
    const id = event.currentTarget.dataset.id
    if (this.data.hasDockStatistics && id === 'projectStatistics') return
    const from = this.data.tabs.findIndex(tab => tab.id === id)
    const touch = event.touches[0]
    const startY = touchY(touch)
    if (from < 0 || !Number.isFinite(startY)) return
    this.setData({ selectedId: id })
    const drag = this.drag = { id, from, to: from, startY, finger: touch.identifier }
    this.createSelectorQuery().selectAll('.navigation-order-row').boundingClientRect(rows => {
      if (this.drag !== drag) return
      if (rows?.length !== this.data.tabs.length || !rows[from].height) return this.cancelSort()
      drag.rowHeight = rows[from].height
      drag.rows = rows
    }).exec()
    this.createSelectorQuery().select('.navigation-menu-title').boundingClientRect(rect => {
      if (this.drag === drag) drag.menuTop = rect?.top
    }).exec()
  },
  trackSort(touch) {
    const drag = this.drag
    const y = touchY(touch)
    if (!drag?.rowHeight || touch?.identifier !== drag.finger || !Number.isFinite(y)) return
    const distance = y - drag.startY
    if (!drag.active) {
      if (Math.abs(distance) < 6) return
      drag.active = true
      lightImpact()
    }
    const last = this.data.tabs.length - 1
    const offset = Math.max(-drag.from * drag.rowHeight, Math.min((last - drag.from) * drag.rowHeight, distance))
    const to = drag.rows.every(row => Number.isFinite(row.top))
      ? drag.rows.reduce((closest, row, index) =>
        Math.abs(y - row.top - row.height / 2) < Math.abs(y - drag.rows[closest].top - drag.rows[closest].height / 2)
          ? index : closest, drag.from)
      : drag.from + Math.round(offset / drag.rowHeight)
    const offsets = this.data.tabs.map((_, index) => {
      if (index === drag.from) return offset
      if (index > drag.from && index <= to) return -drag.rowHeight
      if (index < drag.from && index >= to) return drag.rowHeight
      return 0
    })
    const patch = { sort: { from: drag.from, offsets } }
    const toDock = Number.isFinite(drag.menuTop) ? y < drag.menuTop : this.data.tabs[to].dockEnabled
    if (to !== drag.to || toDock !== drag.toDock) {
      drag.to = to
      drag.toDock = toDock
      const order = this.data.tabs.map(tab => tab.id)
      order.splice(drag.from, 1)
      order.splice(to, 0, drag.id)
      for (const id of this.data.layout.order) {
        if (!order.includes(id)) order.push(id)
      }
      drag.layout = { ...this.data.layout, order }
      if (toDock !== this.data.tabs[drag.from].dockEnabled) {
        drag.layout = transferTab(drag.layout, drag.id, toDock)
      }
      patch.previewTabs = visibleTabs(drag.layout)
    }
    this.setData(patch)
  },
  moveSort(event) {
    if (event.touches.length !== 1) return this.cancelSort()
    this.trackSort(event.touches[0])
  },
  endSort(event) {
    const drag = this.drag
    if (!drag) return
    if (event.touches?.some(touch => touch.identifier === drag.finger)) return
    if (drag.active) this.suppressSortTapUntil = Date.now() + 350
    if (!drag.active || !drag.layout) return this.cancelSort()
    this.updateLayout(drag.layout)
  },
  cancelSort() {
    this.drag = null
    if (this.data.sort) this.setData({ sort: null, previewTabs: visibleTabs(this.data.layout) })
  },
  selectEntry(event) {
    if (Date.now() < (this.suppressSortTapUntil || 0)) return
    const { id } = event.currentTarget.dataset
    if (this.data.previewTabs.some(tab => tab.id === id)) this.setData({ selectedId: id })
  },
  toggleStatistics() {
    if (this.drag || Date.now() < (this.suppressSortTapUntil || 0)) return
    this.setData({ statisticsExpanded: !this.data.statisticsExpanded })
  },
  onEntryTap(event) {
    this.selectEntry(event)
    if (this.data.hasDockStatistics && event.currentTarget.dataset.id === 'statistics') this.toggleStatistics()
  },
  onPreviewSelect(event) {
    if (this.data.previewTabs.some(tab => tab.id === event.detail.id)) {
      this.setData({ selectedId: event.detail.id })
    }
  },
  updateLayout(layout) {
    try {
      saveTabLayout(layout)
      this.showLayout(layout)
    } catch (_) {
      this.showLayout(readTabLayout())
      wx.showToast({ title: '布局未保存，请重试', icon: 'none' })
    }
  }
})
