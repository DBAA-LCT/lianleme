// 作者：DBAA-LCT｜底部导航交互逻辑
const { usesChristmasTheme } = require('../utils/seasonal-theme')
const { prefersReducedMotion } = require('../utils/motion-preference')
const { lightImpact } = require('../utils/haptics')
const { TouchGesture, dragPosition, tabAt } = require('../utils/tab-gestures')
const { readTabLayout, visibleTabs, dockTabs } = require('../utils/tab-layout')
const { queueStatisticsEntry, statisticsDefaultView } = require('../utils/statistics-preference')

// The custom tabBar never receives pageLifetimes (documented by WeChat), so the
// switch lock must be released by Page.onShow -> syncSelected, by the switchTab
// callbacks, or by this fallback timer. Otherwise a successful switch leaves the
// source dock locked forever and the tab bar stops responding after a few taps.
const SWITCH_TIMEOUT = 1200
let dockHandoff
let menuIconHandoff
let arrowVisibleUntil = 0
const initialMenu = visibleTabs(readTabLayout())

function adjacentStatistics(tabs) {
  const project = tabs.find(tab => tab.id === 'projectStatistics')
  if (!project) return tabs
  const result = tabs.filter(tab => tab.id !== 'projectStatistics')
  const dateIndex = result.findIndex(tab => tab.id === 'statistics')
  result.splice(dateIndex >= 0 ? dateIndex + 1 : result.length, 0, project)
  return result
}

function dockIndexFor(list, tab) {
  const id = tab?.id === 'projectStatistics' ? 'statistics' : tab?.id
  return list.findIndex(item => item.id === id)
}

Component({
  properties: {
    previewCollapsed: Boolean,
    previewSeasonal: Boolean,
    previewExpandMode: {
      type: String,
      observer(mode) { if (this.data.previewTabs?.length) this.setData({ expandMode: mode === 'swipe' ? 'swipe' : 'button' }) }
    },
    previewSelectedId: {
      type: String,
      observer(id) {
        if (this.data.previewTabs?.length) {
          this.selectPreviewTab(this.data.menuList.find(tab => tab.id === id), true)
        }
      }
    },
    previewTabs: {
      type: Array,
      observer(menuList) {
        if (!menuList.length) return
        const list = dockTabs(menuList)
        menuList = adjacentStatistics(menuList)
        const menuOpen = this.previewInitialized ? this.data.menuOpen : !this.data.previewCollapsed
        this.previewInitialized = true
        const previousPath = this.data.menuList[this.data.menuSelected]?.pagePath
        const previousIndex = menuList.findIndex(item => this.data.previewSelectedId
          ? item.id === this.data.previewSelectedId : item.pagePath === previousPath)
        const menuSelected = previousIndex >= 0 ? previousIndex : menuList.findIndex(item => item.id === 'today')
        const selected = dockIndexFor(list, menuList[menuSelected])
        this.setData({ list, menuList, selected, menuSelected, menuOpen, dragIndex: selected, selectionReady: true,
          ...(this.data.previewExpandMode ? { expandMode: this.data.previewExpandMode === 'swipe' ? 'swipe' : 'button' } : {}),
          animateSelection: false, reduceMotion: prefersReducedMotion() })
      }
    }
  },
  data: {
    christmasSeason: false,
    menuIconFlight: null,
    arrowVisible: false,
    expandMode: readTabLayout().expandMode,
    menuOpen: false,
    selected: -1,
    menuSelected: -1,
    hidden: false,
    selectionReady: false, animateSelection: false, highlightFrom: -1,
    dragging: false, dragIndex: -1, dragSelected: -1,
    list: dockTabs(initialMenu),
    menuList: adjacentStatistics(initialMenu)
  },
  lifetimes: {
    ready() { if (this.pageTabIndex != null) this.syncSelected(this.pageTabIndex) },
    detached() { this.releaseSwitch(); clearTimeout(this.arrowTimer); clearTimeout(this.iconFlightTimer) }
  },
  observers: {
    hidden(value) { if (value) this.resetMenu() }
  },
  methods: {
    setSeasonalTheme(christmasSeason) {
      if (this.data.christmasSeason !== christmasSeason) this.setData({ christmasSeason })
    },
    finishMenuIconFlight() {
      clearTimeout(this.iconFlightTimer)
      if (this.data.menuIconFlight) this.setData({ menuIconFlight: null })
    },
    animateMenuIcon(flight) {
      if (!flight || this.data.reduceMotion) return
      clearTimeout(this.iconFlightTimer)
      this.setData({ menuIconFlight: flight })
      this.iconFlightTimer = setTimeout(() => this.finishMenuIconFlight(), 400)
    },
    measureMenuIcon(index, callback) {
      if (this.data.reduceMotion || this.data.expandMode === 'swipe' || !this.createSelectorQuery) return callback(null)
      this.createSelectorQuery().selectAll('.dock-menu-icon').boundingClientRect()
        .select('.dock-icon-landing').boundingClientRect().exec(([icons, target]) => {
          const source = icons?.[index]
          if (!source || !target) return callback(null)
          callback({ icon: this.data.menuList[index].icon, x: source.left, y: source.top,
            width: source.width, height: source.height,
            dx: target.left - source.left - source.width / 2,
            dy: target.top - source.top - source.height / 2 })
        })
    },
    showArrow() {
      if (this.data.expandMode !== 'swipe') return
      clearTimeout(this.arrowTimer)
      if (!this.data.arrowVisible) this.setData({ arrowVisible: true })
    },
    scheduleArrowHide() {
      if (this.data.expandMode !== 'swipe') return
      if (!this.data.previewTabs?.length) arrowVisibleUntil = Date.now() + 3000
      this.hideArrowAfter(3000)
    },
    hideArrowAfter(delay) {
      this.showArrow()
      this.arrowTimer = setTimeout(() => {
        this.arrowTimer = null
        this.setData({ arrowVisible: false })
      }, delay)
    },
    resetMenu() {
      if (this.data.menuOpen) this.setData({ menuOpen: false })
    },
    setMenuOpen(open) {
      if (this.data.hidden || !this.data.selectionReady || this.data.menuOpen === open) return
      this.tabGesture = null
      if (this.data.dragging) this.onTabTouchCancel()
      this.setData({ menuOpen: open })
    },
    toggleMenu() {
      if (this.switching) return
      this.scheduleArrowHide()
      this.setMenuOpen(!this.data.menuOpen)
    },
    closeMenu() { this.setMenuOpen(false) },
    ignoreMenuTouch() {},
    selectPreviewTab(tab, fromMenu) {
      if (!tab) return
      const menuId = !fromMenu && tab.id === 'statistics' && statisticsDefaultView() === 'project' ? 'projectStatistics' : tab.id
      const menuSelected = this.data.menuList.findIndex(item => item.id === menuId)
      const selected = dockIndexFor(this.data.list, tab)
      if (menuSelected === this.data.menuSelected) return
      this.setData({ selected, menuSelected, dragIndex: selected, animateSelection: true })
      this.triggerEvent?.('previewselect', { id: menuId })
    },
    chooseMenuTab(event) {
      this.scheduleArrowHide()
      const index = Number(event.currentTarget.dataset.index)
      const tab = this.data.menuList[index]
      if ((!this.data.previewTabs?.length && !this.data.menuOpen) || this.switching || this.measuringMenuIcon) return
      if (!tab) return
      const select = flight => {
        this.measuringMenuIcon = false
        if (this.data.previewTabs?.length) {
          this.selectPreviewTab(tab, true)
          this.animateMenuIcon(flight)
          return
        }
        this.closeMenu()
        if (flight && tabAt(this.pageTabIndex)?.pagePath === tab.pagePath) {
          this.animateMenuIcon(flight)
        } else if (flight) {
          menuIconHandoff = { to: tab.pagePath, flight, expires: Date.now() + SWITCH_TIMEOUT }
        }
        this.openTab(tab, 'date')
      }
      if (dockIndexFor(this.data.list, tab) >= 0) return select(null)
      this.measuringMenuIcon = true
      this.measureMenuIcon(index, select)
    },
    releaseSwitch() {
      this.switching = false
      if (this.switchTimer) { clearTimeout(this.switchTimer); this.switchTimer = null }
    },
    syncSelected(pageTabIndex, pageData) {
      const pageTab = tabAt(pageTabIndex)
      if (!Number.isInteger(pageTabIndex) || !pageTab) return
      const { pagePath } = pageTab
      this.pageTabIndex = pageTabIndex
      const layout = readTabLayout()
      const tabs = visibleTabs(layout)
      const list = dockTabs(tabs)
      const menuList = adjacentStatistics(tabs)
      const index = dockIndexFor(list, pageTab)
      const sameLayout = list.length === this.data.list.length
        && list.every((item, itemIndex) => item.pagePath === this.data.list[itemIndex].pagePath)
      // The current Page.onShow/onReady is the only source of truth. Each tab
      // page owns a different custom-tab-bar instance, so never infer its index
      // from another page or preserve a destination selected while leaving.
      // Re-entering this page is the only reliable moment to drop the lock left
      // by the previous switch away from it.
      this.releaseSwitch()
      this.tabGesture = null
      this.resetMenu()
      const pages = typeof getCurrentPages === 'function' ? getCurrentPages() : []
      const page = pages[pages.length - 1]
      const route = page?.route
      const visibleData = pageData || (route && '/' + route.replace(/^\/+/, '') === pagePath ? page.data : null)
      const hidden = visibleData ? !!(visibleData.modalOpen || visibleData.feedOpen || visibleData.cancelOpen
        || visibleData.noteEditor || visibleData.recordHistoryId || visibleData.checklistShare
        || visibleData.draft || visibleData.planDraft) : this.data.hidden
      const menuId = visibleData && pageTab.id === 'statistics' && visibleData.statsMode === 'project'
        ? 'projectStatistics' : pageTab.id
      const menuSelected = menuList.findIndex(item => item.id === menuId)
      const handoff = dockHandoff?.to === pagePath ? dockHandoff : null
      if (dockHandoff) dockHandoff = null
      if (handoff?.showArrow) arrowVisibleUntil = Date.now() + 3000
      const arrowRemaining = arrowVisibleUntil - Date.now()
      const arrowVisible = layout.expandMode === 'swipe' && arrowRemaining > 0
      clearTimeout(this.arrowTimer)
      const highlightFrom = handoff && handoff.expires > Date.now() && sameLayout
        ? handoff.from : sameLayout && index === this.data.selected ? this.data.highlightFrom : -1
      this.setData({ list, menuList, menuSelected, arrowVisible, expandMode: layout.expandMode, reduceMotion: prefersReducedMotion(), hidden, selected: index, dragIndex: index, dragSelected: index, dragging: false,
        selectionReady: true, animateSelection: false, highlightFrom,
        christmasSeason: visibleData?.christmasSeason ?? usesChristmasTheme() }, () => {
        if (this.createSelectorQuery) this.measureTabs()
      })
      if (arrowVisible) this.hideArrowAfter(arrowRemaining)
      if (menuIconHandoff?.to === pagePath && menuIconHandoff.expires > Date.now()) {
        const flight = menuIconHandoff.flight
        menuIconHandoff = null
        this.animateMenuIcon(flight)
      }
    },
    switchTab(event) {
      this.scheduleArrowHide()
      if (Date.now() < (this.ignoreTapUntil || 0)) return
      const index = Number(event.currentTarget.dataset.index)
      if (this.data.previewTabs?.length) return this.selectPreviewTab(this.data.list[index], false)
      if (this.data.menuOpen) return
      if (Date.now() < (this.ignoreTapUntil || 0)) return
      this.selectTab(index)
    },
    selectTab(index) {
      if (Number.isInteger(index)) this.openTab(this.data.list[index], 'combined')
    },
    openTab(tab, statisticsEntry) {
      if (!tab || this.switching || this.data.hidden || !this.data.selectionReady) return
      // 日期统计与待办统计共用 /pages/calendar/calendar 这一个原生页签，
      // 菜单入口只决定页内初始视图，两者都走 switchTab，不再压栈。
      const entry = tab.statisticsEntry || (tab.id === 'statistics' ? statisticsEntry : null)
      const currentPath = (tabAt(this.pageTabIndex) || this.data.list[this.selected])?.pagePath
      if (tab.pagePath === currentPath) {
        if (entry && typeof getCurrentPages === 'function') {
          getCurrentPages().slice(-1)[0]?.openStatisticsEntry?.(entry)
        }
        return
      }
      lightImpact()
      this.switching = true
      const handoff = { from: this.data.dragging ? this.data.dragIndex : this.data.selected, to: tab.pagePath,
        expires: Date.now() + SWITCH_TIMEOUT, showArrow: this.data.expandMode === 'swipe' }
      if (handoff.showArrow) this.showArrow()
      const cancelEntry = entry ? queueStatisticsEntry(entry, handoff.expires) : null
      dockHandoff = handoff
      if (this.switchTimer) clearTimeout(this.switchTimer)
      this.switchTimer = setTimeout(() => { cancelEntry?.(); this.releaseSwitch() }, SWITCH_TIMEOUT)
      // Keep the source dock on the source page and switch immediately. The
      // destination page paints its own dock and loading state in Page.onShow.
      wx.switchTab({
        url: tab.pagePath,
        success: () => this.releaseSwitch(),
        fail: () => {
          if (menuIconHandoff?.to === tab.pagePath) menuIconHandoff = null
          cancelEntry?.()
          if (dockHandoff === handoff) dockHandoff = null
          this.releaseSwitch()
          this.setData({ dragging: false, dragIndex: this.data.selected, dragSelected: this.data.selected })
        }
      })
    },
    measureTabs() {
      this.createSelectorQuery().selectAll('.tab-item').boundingClientRect(rects => { this.tabRects = rects }).exec()
    },
    measureBounds(callback) {
      this.createSelectorQuery().select('.tabbar').boundingClientRect(callback).exec()
    },
    onTabTouchStart(event) {
      if ((this.data.previewTabs?.length && this.data.expandMode !== 'swipe') || this.data.menuOpen || this.switching || this.data.hidden || !this.data.selectionReady) return
      this.finishHighlight()
      this.tabGesture = new TouchGesture(event)
      this.measureTabs()
    },
    onTabTouchMove(event) {
      if (this.tabGesture) this.showArrow()
      if (!this.tabGesture) return
      const movement = this.tabGesture.update(event)
      if (!movement) return this.onTabTouchCancel()
      if (movement.axis === 'y' && movement.dy < -24 && this.data.expandMode === 'swipe') {
        this.ignoreTapUntil = Date.now() + 350
        this.setMenuOpen(true)
        return
      }
      if (movement.axis !== 'x' || this.data.previewTabs?.length) return
      const position = dragPosition(movement.x, this.tabRects)
      if (position == null) return
      this.setData({ dragging: true, dragIndex: position,
        dragSelected: Math.max(0, Math.min(this.data.list.length - 1, Math.round(position))) })
    },
    onTabTouchEnd(event) {
      const gesture = this.tabGesture
      this.tabGesture = null
      if (!gesture) return
      if (this.data.previewTabs?.length) return
      const movement = gesture.update(event, true)
      if (!movement || movement.axis !== 'x') return this.onTabTouchCancel()
      const position = dragPosition(movement.x, this.tabRects)
      if (position == null) return this.onTabTouchCancel()
      this.ignoreTapUntil = Date.now() + 350
      const target = Math.max(0, Math.min(this.data.list.length - 1, Math.round(position)))
      if (target === this.data.selected) return this.onTabTouchCancel()
      // Keep the finger-following target visible only during the native handoff.
      // The source page's selected value itself remains unchanged.
      this.setData({ dragging: true, dragIndex: target, dragSelected: target })
      this.selectTab(target)
    },
    onTabTouchCancel() {
      if (this.data.dragging) this.ignoreTapUntil = Date.now() + 350
      this.tabGesture = null
      this.setData({ animateSelection: this.data.dragging, dragging: false, dragIndex: this.data.selected, dragSelected: this.data.selected })
    },
    finishHighlight() {
      if (this.data.highlightFrom >= 0) this.setData({ highlightFrom: -1 })
    }
  }
})
