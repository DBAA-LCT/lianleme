// 作者：DBAA-LCT｜卡片堆叠交互逻辑
const { TouchGesture } = require('../../utils/tab-gestures')
const { defaultSkipReason } = require('../../utils/skip-reason')
const { socialEnabled } = require('../../utils/social-mode')

function orbitPose(angle, count) {
  const radians = angle * Math.PI / 180
  // Keep the circular positions, but turn the faces toward the viewer.
  // Four tangent cards otherwise leave both neighbours exactly edge-on.
  return {
    orbitFaceAngle: Math.sin(radians) * 48 - angle,
    orbitPeekX: count === 2 ? Math.round(440 * (1 - Math.cos(radians)) / 2) : 0,
    orbitOpacity: .62 + .38 * (1 + Math.cos(radians)) / 2
  }
}

Component({
  properties: {
    items: { type: Array, value: [] },
    layout: { type: String, value: 'stack' },
    standalone: { type: Boolean, value: false },
    guideAction: String,
    christmas: Boolean,
    reminderTimeExpanded: Boolean,
    viewportScale: { type: Number, value: 1 },
    timing: Boolean,
    timerText: String,
    timerStopped: Boolean,
    timerElsewhere: Boolean,
    cardTint: { type: String, value: '#F1EFEB' },
    selectionDate: { type: String, value: '' },
    statistics: { type: Boolean, value: false },
    period: { type: String, value: '' },
    sorting: { type: Boolean, value: false },
    busy: { type: Boolean, value: false },
    busyId: { type: String, value: '' },
    finishingId: { type: String, value: '' },
    reversingId: { type: String, value: '' },
    favoriteBusyId: { type: String, value: '' },
    loading: { type: Boolean, value: false },
    error: { type: String, value: '' },
    suspended: { type: Boolean, value: false }
  },
  data: { cards: [], deckHeight: 0, activeId: '', activeIndex: 0, activeItem: null, skipMode: false, timerMode: false, repeatMenuOpen: false, repeatMode: '', pendingCount: 0, rotationPaused: true, dragX: 0, dragging: false, orbitRadius: 180, orbitAngle: 0, orbitDragAngle: 0, socialEnabled: socialEnabled() },
  lifetimes: {
    attached() { this.attached = true; this.armRotation() },
    detached() {
      this.attached = false
      this.clearRotation()
      this.gesture = null
      this.pendingCompletedId = null
    }
  },
  pageLifetimes: {
    show() { this.visible = true; this.advanceCompletedCheckin(); this.armRotation() },
    hide() {
      this.visible = false
      this.closeRepeatCheckinMenu()
      if (this.data.repeatMode) this.setData({ repeatMode: '' })
      this.clearRotation()
      this.touchCancel()
    }
  },
  observers: {
    'items,sorting,activeId,layout,statistics,selectionDate'(items, sorting, activeId, layout, statistics, selectionDate) {
      layout = layout || this.data.layout
      statistics = statistics == null ? this.data.statistics : statistics
      const ordered = statistics ? [...items] : [...items].sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned))
      const resetAfterSort = this.wasSorting && !sorting
      this.wasSorting = sorting
      const startToday = !statistics && !sorting && selectionDate && ordered.length
        && this.selectedDate !== selectionDate
      if (startToday) this.selectedDate = selectionDate
      const firstPending = startToday && ordered.find(item => !item.checked_today)
      const selected = !startToday && !resetAfterSort && ordered.some(item => item.id === activeId)
        ? activeId : (firstPending || ordered[0] || {}).id || ''
      const activeIndex = Math.max(0, ordered.findIndex(item => item.id === selected))
      const quantity = Math.max(1, ordered.length)
      const step = 360 / quantity
      const neighbourAngle = step * Math.PI / 180
      const orbitRadius = ordered.length < 2 ? 0 : ordered.length === 2 ? 300
        : Math.round(285 / (Math.sin(neighbourAngle) - 285 * (1 - Math.cos(neighbourAngle)) / 1400))
      const baseAngle = -activeIndex * step
      const orbitAngle = this.orbitTarget && this.orbitTarget.id === selected ? this.orbitTarget.angle
        : baseAngle + 360 * Math.round(((this.data.orbitAngle || 0) - baseAngle) / 360)
      this.orbitTarget = null
      const colors = ['142,249,252','142,252,204','142,252,157','215,252,142','252,252,142','252,208,142','252,142,142','252,142,239','204,142,252','142,202,252']
      if (this.gesture && this.gesture.activeId !== selected) this.touchCancel()
      let stackOffset = 0
      const cards = ordered.map((item, index) => {
        const active = !sorting && item.id === selected
        const slot = active ? 'center' : index === (activeIndex + 1) % ordered.length ? 'right'
          : ordered.length > 2 && index === (activeIndex - 1 + ordered.length) % ordered.length ? 'left' : 'hidden'
        const top = sorting ? index * 168 : layout === 'stack' ? stackOffset : 0
        stackOffset += active ? 540 : 100
        return { ...item, active, top, slot, tone: index % 3, orbitAngle: index * step, orbitColor: colors[index % colors.length],
        ...orbitPose(orbitAngle + index * step, quantity),
        canMoveUp: index > 0 && !item.pinned && !ordered[index - 1].pinned,
        canMoveDown: index < ordered.length - 1 && !item.pinned && !ordered[index + 1].pinned }
      })
      const deckHeight = !cards.length ? 0 : sorting ? (cards.length - 1) * 168 + 144 : layout === 'stack' ? (cards.length - 1) * 100 + 564 : 548
      const activeItem = cards[activeIndex] || null
      if (this.data.standalone && activeItem) {
        const record = activeItem.my_checkin
        activeItem.checkinSteps = activeItem.checked_today && !record?.skipped && Number.isInteger(record?.werun_steps)
          ? record.werun_steps : null
        activeItem.skipLabel = activeItem.skipLabel || defaultSkipReason(activeItem.title)
        const records = activeItem.my_checkins || (activeItem.my_checkin ? [activeItem.my_checkin] : [])
        activeItem.todayCheckinCount = records.filter(record => !record.skipped).length
      }
      const patch = { cards, deckHeight, activeIndex, pendingCount: cards.filter(card => !card.checked_today).length, activeItem, orbitRadius, orbitAngle }
      const preferredMode = activeItem?.checkin_mode || activeItem?.starter_mode
      const previousMode = this.data.activeItem?.checkin_mode || this.data.activeItem?.starter_mode
      if (startToday || activeItem?.id !== this.data.activeItem?.id || activeItem?.checked_today
          || this.data.activeItem?.checked_today || preferredMode !== previousMode) {
        const mode = this.data.standalone && !activeItem?.checked_today ? preferredMode : null
        patch.skipMode = mode === 'skip'
        patch.timerMode = mode === 'timer'
      }
      if (startToday || activeItem?.id !== this.data.activeItem?.id || !activeItem?.checked_today || activeItem.my_checkin?.skipped) {
        patch.repeatMenuOpen = false
        patch.repeatMode = ''
      }
      if (activeId !== selected) patch.activeId = selected
      this.setData(patch)
      this.advanceCompletedCheckin()
      this.armRotation()
    },
    timing(timing) {
      if (timing && this.data.repeatMode) this.setData({ repeatMode: '' })
    },
    'busy,finishingId,favoriteBusyId,loading,sorting,suspended'() {
      // The page supplies finishingId only after the check-in request succeeds.
      // Keep that card visible until both the feedback and busy state finish.
      if (!this.data.statistics && this.data.finishingId) {
        this.pendingCompletedId = this.data.finishingId
        if (this.data.repeatMode && this.data.finishingId === this.data.activeId) this.setData({ repeatMode: '' })
      }
      if (this.blocked()) {
        this.closeRepeatCheckinMenu()
        this.touchCancel()
      } else this.advanceCompletedCheckin()
      this.armRotation()
    }
  },
  methods: {
    orbitPosePatch(dragAngle = 0) {
      if (this.data.layout !== 'orbit') return {}
      const patch = {}
      this.data.cards.forEach((card, index) => {
        const pose = orbitPose(this.data.orbitAngle + dragAngle + card.orbitAngle, this.data.cards.length)
        Object.keys(pose).forEach(key => { patch[`cards[${index}].${key}`] = pose[key] })
      })
      return patch
    },
    advanceCompletedCheckin() {
      if (!this.pendingCompletedId || this.blocked() || this.visible === false) return
      const completedId = this.pendingCompletedId
      this.pendingCompletedId = null
      if (this.data.statistics || this.data.activeId !== completedId) return
      const cards = this.data.cards
      const from = cards.findIndex(card => card.id === completedId)
      if (from < 0 || !cards[from].checked_today) return
      this.pauseRotation()
      for (let offset = 1; offset < cards.length; offset++) {
        const next = cards[(from + offset) % cards.length]
        if (!next.checked_today) {
          this.orbitTarget = null
          this.setData({ activeId: next.id })
          return
        }
      }
    },
    clearRotation() { if (this.rotationTimer) clearTimeout(this.rotationTimer); this.rotationTimer = null },
    armRotation() {
      this.clearRotation()
      if (!this.attached || this.visible === false || this.data.statistics || this.data.layout === 'stack' || this.data.rotationPaused || this.blocked() || this.data.items.length < 2) return
      this.rotationTimer = setTimeout(() => {
        this.rotationTimer = null
        if (!this.blocked() && !this.data.rotationPaused && this.visible !== false) this.advance(1)
        this.armRotation()
      }, this.data.layout === 'orbit' ? Math.max(1200, 20000 / this.data.items.length) : 5000)
    },
    blocked() { return this.data.sorting || this.data.loading || this.data.busy || !!this.data.finishingId || !!this.data.favoriteBusyId || this.data.suspended },
    pauseRotation() { this.clearRotation(); if (!this.data.rotationPaused) this.setData({ rotationPaused: true }) },
    toggleRotation() {
      if (this.blocked() || this.data.statistics || this.data.layout === 'stack') return
      this.setData({ rotationPaused: !this.data.rotationPaused })
      this.armRotation()
    },
    advance(delta) {
      if (this.blocked() || !Number.isInteger(delta) || !delta || this.data.cards.length < 2) return
      const count = this.data.cards.length
      const index = ((this.data.activeIndex + delta) % count + count) % count
      if (this.data.layout === 'orbit') this.orbitTarget = { id: this.data.cards[index].id, angle: this.data.orbitAngle - delta * 360 / count }
      this.setData({ activeId: this.data.cards[index].id })
    },
    navigate(event) { this.pauseRotation(); this.advance(Number(event.currentTarget.dataset.delta)) },
    touchStart(event) {
      // Leave native controls untouched until their tap completes. Updating the
      // ring/drag state here can move or repaint the touched button mid-gesture.
      if (event.mark && event.mark.localgesture) {
        this.clearRotation()
        this.gesture = null
        return
      }
      this.pauseRotation()
      this.touchCancel()
      if (this.blocked() || this.data.cards.length < 2) return
      const gesture = new TouchGesture(event)
      if (!gesture.start) return
      gesture.activeId = this.data.activeId
      gesture.width = typeof wx !== 'undefined' && typeof wx.getWindowInfo === 'function' ? wx.getWindowInfo().windowWidth : 375
      this.gesture = gesture
    },
    touchMove(event) {
      if (!this.gesture) return
      const movement = this.gesture.update(event)
      if (!movement) { this.touchCancel(); return }
      if (Math.max(Math.abs(movement.dx), Math.abs(movement.dy)) >= 8) this.suppressTapUntil = Date.now() + 350
      if (movement.axis !== 'x') return
      const radiusPx = this.data.orbitRadius * this.gesture.width / 750
      const orbitDragAngle = radiusPx ? movement.dx / radiusPx * 180 / Math.PI : 0
      this.setData({ dragging: true, dragX: movement.dx,
        orbitDragAngle, ...this.orbitPosePatch(orbitDragAngle) })
    },
    touchCancel(event) {
      if (!this.gesture && event && event.mark && event.mark.localgesture) {
        this.armRotation()
        return
      }
      if (this.gesture || this.data.dragging) this.suppressTapUntil = Date.now() + 350
      this.gesture = null
      this.setData({ dragging: false, dragX: 0, orbitDragAngle: 0, ...this.orbitPosePatch() })
    },
    touchEnd(event) {
      const gesture = this.gesture
      if (!gesture && event.mark && event.mark.localgesture) {
        this.armRotation()
        return
      }
      this.gesture = null
      this.setData({ dragging: false, dragX: 0, orbitDragAngle: 0, ...this.orbitPosePatch() })
      if (!gesture || this.blocked() || gesture.activeId !== this.data.activeId) return
      const movement = gesture.update(event, true)
      if (!movement) { this.suppressTapUntil = Date.now() + 350; return }
      const distance = Math.abs(movement.dx)
      if (Math.max(distance, Math.abs(movement.dy)) >= 8) this.suppressTapUntil = Date.now() + 350
      if (movement.axis !== 'x') return
      const flick = distance >= 24 && Math.abs(movement.velocity) >= .45 && movement.velocity * movement.dx > 0
      if (distance < Math.max(44, gesture.width * .16) && !flick) return
      const radiusPx = this.data.orbitRadius * gesture.width / 750
      const steps = this.data.layout === 'orbit' && radiusPx
        ? Math.max(1, Math.round(distance / radiusPx * 180 / Math.PI / (360 / this.data.cards.length))) : 1
      this.advance((movement.dx < 0 ? 1 : -1) * steps)
    },
    retry() { this.triggerEvent('retry') },
    noop() {},
    startSort(event) {
      if (this.data.statistics || this.data.sorting || this.data.items.length < 2 || Date.now() < (this.suppressTapUntil || 0)) return
      if (!this.data.cards.some(card => card.id === event.currentTarget.dataset.id)) return
      this.sort()
    },
    sort() {
      if (this.data.statistics) return
      if (!this.data.loading && !this.data.busy && !this.data.favoriteBusyId) {
        this.pauseRotation()
        this.triggerEvent('sort')
      }
    },
    move(event) {
      if (!this.data.sorting || this.data.loading || this.data.busy || this.data.favoriteBusyId) return
      const card = this.data.cards.find(item => item.id === event.currentTarget.dataset.id)
      const direction = Number(event.currentTarget.dataset.direction)
      if (!card || (direction === -1 ? !card.canMoveUp : direction !== 1 || !card.canMoveDown)) return
      this.triggerEvent('move', { id: card.id, direction })
    },
    toggleFavorite(event) {
      if (this.data.statistics || Date.now() < (this.suppressTapUntil || 0)) return
      if (this.data.favoriteBusyId || this.data.loading || this.data.busy || (this.data.standalone && this.data.suspended)) return
      this.pauseRotation()
      this.triggerEvent('favorite', { id: event.currentTarget.dataset.id })
    },
    openCard(event) {
      if (this.blocked() || Date.now() < (this.suppressTapUntil || 0)) return
      const id = event.currentTarget.dataset.id
      if (!this.data.cards.some(item => item.id === id)) return
      if (this.data.statistics) { this.triggerEvent('open', { id }); return }
      this.pauseRotation()
      if (id !== this.data.activeId) this.setData({ activeId: id })
    },
    openFeed(event) {
      if (this.data.statistics) return
      if (this.blocked() || Date.now() < (this.suppressTapUntil || 0)) return
      const id = event.currentTarget.dataset.id
      if (id === this.data.activeId) { this.pauseRotation(); this.triggerEvent('open', { id }) }
    },
    editNote(event) {
      const { id } = event.currentTarget.dataset
      if (this.data.statistics || id !== this.data.activeId || this.blocked() || Date.now() < (this.suppressTapUntil || 0)) return
      const item = this.data.activeItem
      if (!item || !item.checked_today || !item.my_checkin) return
      this.pauseRotation()
      this.triggerEvent('editnote', { id })
    },
    repeatCheckin() {
      const { activeItem: item, timing, reversingId, repeatMenuOpen } = this.data
      if (this.blocked() || timing || reversingId || !item?.checked_today || item.isGuide || item.my_checkin?.skipped) return
      this.setData({ repeatMenuOpen: !repeatMenuOpen })
    },
    closeRepeatCheckinMenu() {
      if (this.data.repeatMenuOpen) this.setData({ repeatMenuOpen: false })
    },
    selectRepeatCheckin(event) {
      const { activeItem: item, repeatMenuOpen, timing, timerElsewhere, reversingId } = this.data
      const { id, mode } = event.currentTarget.dataset
      if (!repeatMenuOpen || this.blocked() || timing || reversingId ||
        !item?.checked_today || item.id !== id || item.my_checkin?.skipped) return
      if (mode !== 'normal' && (mode !== 'timer' || timerElsewhere)) return
      this.setData({ repeatMenuOpen: false, repeatMode: mode })
    },
    openCheckinRecords() {
      if (this.blocked() || !this.data.activeItem?.my_checkins?.length) return
      this.triggerEvent('checkinrecords', { id: this.data.activeItem.id })
    },
    requestCancel(event) {
      const { id } = event.currentTarget.dataset
      if (this.blocked() || id !== this.data.activeId || !this.data.activeItem?.my_checkin?.id) return
      this.triggerEvent('cancelcheckin', { id })
    },
    openInvite() {
      if (!this.blocked() && (this.data.activeItem?.can_manage_uid || this.data.activeItem?.can_manage_invite)) {
        this.triggerEvent('invite', { id: this.data.activeItem.id })
      }
    },
    shareCheckin(event) {
      const { id } = event.currentTarget.dataset
      if (id && !this.blocked()) this.triggerEvent('sharecheckin', { id })
    },
    reminderIntent(event) {
      const id = event.detail && event.detail.id
      if (this.data.statistics || id !== this.data.activeId || this.blocked() ||
          Date.now() < (this.suppressTapUntil || 0)) return
      this.triggerEvent('reminderintent', { id })
    },
    reminderUpdated(event) { this.triggerEvent('reminderupdated', event.detail) },
    openReminderSettings() {
      const item = this.data.activeItem
      if (this.blocked() || !item?.favorite || (item.isGuide && !item.isDemo)) return
      this.triggerEvent('remindertime', { id: item.id })
    },
    toggleManagedReminder(id) {
      const item = this.data.activeItem
      if (this.blocked() || item?.id !== id || !item.checked_today || item.today_only) return
      return this.selectComponent('#project-reminder')?.toggle()
    },
    selectCheckinMode(event) {
      const { mode, repeat } = event.currentTarget.dataset
      if (repeat) return this.selectRepeatCheckin(event)
      if (this.blocked() || this.data.timing || !this.data.activeItem || this.data.activeItem.checked_today || this.data.reversingId || (mode === 'timer' && this.data.timerElsewhere)) return
      const timerMode = mode === 'timer'
      const skipMode = mode === 'skip'
      if (timerMode === this.data.timerMode && skipMode === this.data.skipMode) return
      this.setData({ timerMode, skipMode })
      if (this.data.guideAction === 'mode' || this.data.guideAction === 'checkin') {
        this.triggerEvent('guidemodechange', { mode })
      }
    },
    toggleSkipMode() {
      const { activeItem, skipMode, reversingId } = this.data
      if (this.blocked() || this.data.timing || !activeItem || activeItem.checked_today || reversingId) return
      this.setData({ skipMode: !skipMode, timerMode: false })
    },
    toggleTimer() {
      if (!this.blocked() && this.data.repeatMode && !this.data.timing) {
        this.setData({ repeatMode: '' })
        return
      }
      if (this.blocked() || !this.data.activeItem || (this.data.activeItem.checked_today && !this.data.timing) || this.data.reversingId || this.data.timerElsewhere) return
      if (this.data.timing) {
        this.setData({ timerMode: false })
        this.triggerEvent('timercancel')
        return
      }
      this.setData({ timerMode: !this.data.timerMode, skipMode: false })
    },
    checkIn(event) {
      if (this.data.statistics) return
      const id = event.detail && event.detail.id || event.currentTarget.dataset.id
      if (id !== this.data.activeId || this.blocked() || Date.now() < (this.suppressTapUntil || 0)) return
      const skipped = event.detail?.skipped === true
      if (this.data.timing) {
        if (!skipped) this.triggerEvent('timerfinish')
        return
      }
      if (this.data.repeatMode && this.data.activeItem?.checked_today) {
        const timed = this.data.repeatMode === 'timer'
        if (!skipped && (!timed || !this.data.timerElsewhere)) {
          this.triggerEvent(timed ? 'timerstart' : 'checkin', { id, repeat: true })
        }
        return
      }
      if (this.data.timerMode && !this.data.activeItem?.checked_today) {
        if (!skipped) this.triggerEvent('timerstart')
        return
      }
      if (this.data.activeItem?.checked_today || skipped !== this.data.skipMode) return
      this.pauseRotation()
      const { skipReason } = event.detail || {}
      this.triggerEvent('checkin', skipped ? { id, skipped, ...(skipReason ? { skipReason } : {}) } : { id })
    }
  }
})
