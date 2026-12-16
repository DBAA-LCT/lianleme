// 作者：DBAA-LCT｜滑动确认交互逻辑
/* Bencho Slide to confirm · Copyright (c) 2026 Lorenzo Cabra · MIT.
 * Native WeChat adaptation. See LICENSE. */

// The inset the handle keeps from the track, all four sides.
const PAD = 4
// The handle is sized by the track's height. Widening buys travel, not a longer handle.
const HEIGHT = 56
const GRIP = HEIGHT - PAD * 2
const RETURN_MS = 260

const clamp = (value, low, high) => Math.max(low, Math.min(high, value))
const touchX = touch => touch.clientX == null ? touch.pageX : touch.clientX

Component({
  properties: {
    projectId: { type: String, value: '' },
    skipMode: { type: Boolean, value: false },
    skipLabel: { type: String, value: '' },
    done: { type: Boolean, value: false },
    busy: { type: Boolean, value: false },
    disabled: { type: Boolean, value: false },
    requestReminder: { type: Boolean, value: false },
    viewportScale: { type: Number, value: 1 }
  },
  data: { phase: 'idle', x: 0, labelOpacity: 1, arrowOpacity: 1, skipDraft: '', skipReason: '' },
  lifetimes: {
    ready() {
      this.onResize = () => { if (this.grab) this.returnHome(); this.measure() }
      wx.onWindowResize?.(this.onResize)
      this.measure()
    },
    detached() {
      this.detached = true
      this.clearTimers()
      if (this.onResize) wx.offWindowResize?.(this.onResize)
    }
  },
  pageLifetimes: {
    show() { this.measure() },
    hide() { if (this.grab) this.returnHome() }
  },
  observers: {
    viewportScale() {
      if (this.grab) this.returnHome()
      this.measure()
    },
    'projectId,busy,disabled,done'(id, busy, disabled, done) {
      if (this.projectId !== id) {
        this.projectId = id
        this.setData({ skipDraft: '', skipReason: '' })
        this.reset()
        return
      }
      if (this.grab && (busy || disabled || done)) this.returnHome()
      if (this.data.phase !== 'submitting') return
      if (busy || done) {
        this.acknowledged = true
        clearTimeout(this.ackTimer)
      } else if (this.acknowledged) this.returnHome()
    }
  },
  methods: {
    updateSkipReason(event) {
      const skipDraft = event.detail.value
      this.setData({ skipDraft, skipReason: skipDraft.trim() })
    },
    measure() {
      if (!this.createSelectorQuery) return
      this.createSelectorQuery().select('.sld-track').boundingClientRect(rect => {
        if (rect) this.travel = Math.max(0, rect.width / (this.data.viewportScale || 1) - PAD * 2 - GRIP)
      }).exec()
    },
    clearTimers() { clearTimeout(this.returnTimer); clearTimeout(this.ackTimer) },
    reset() {
      this.clearTimers()
      this.grab = null
      this.acknowledged = false
      this.setData({ phase: 'idle', x: 0, labelOpacity: 1, arrowOpacity: 1 })
    },
    available() {
      return !!this.data.projectId && !this.data.done && !this.data.busy && !this.data.disabled && this.data.phase === 'idle'
    },
    touchStart(event) {
      if (!this.available() || !this.travel || event.touches.length !== 1) return
      const touch = event.touches[0]
      this.grab = { id: touch.identifier, start: touchX(touch), travel: this.travel, scale: this.data.viewportScale || 1, x: 0 }
      this.setData({ phase: 'dragging' })
    },
    touchMove(event) {
      if (!this.grab) return
      const touch = event.touches[0]
      if (event.touches.length !== 1 || touch.identifier !== this.grab.id) { this.touchCancel(); return }
      this.move(touch)
    },
    move(touch) {
      const grab = this.grab
      const x = clamp((touchX(touch) - grab.start) / grab.scale, 0, grab.travel)
      if (x === grab.x) return
      grab.x = x
      // The wash, label and arrow all read the same distance. No separate clocks can drift.
      const progress = x / grab.travel
      this.setData({ x, labelOpacity: clamp(1 - progress / .55, 0, 1),
        arrowOpacity: clamp(1 - (progress - .55) / .4, 0, 1) })
    },
    touchEnd(event) {
      const grab = this.grab
      if (!grab) return
      const touch = event.changedTouches.find(item => item.identifier === grab.id)
      if (!touch || event.touches.length) { this.touchCancel(); return }
      this.move(touch)
      this.grab = null
      if (Math.abs(touchX(touch) - grab.start) > 6 || grab.x > 6) this.ignoreTapUntil = Date.now() + 350
      // The end IS the commit. A partial slide cannot trigger a check-in.
      if (grab.x >= grab.travel && !this.data.disabled && !this.data.busy && !this.data.done) this.confirm()
      else if (grab.x) this.returnHome()
      else this.reset()
    },
    touchCancel() {
      if (!this.grab) return
      this.ignoreTapUntil = Date.now() + 350
      this.returnHome()
    },
    returnHome() {
      this.clearTimers()
      this.grab = null
      this.setData({ phase: 'returning', x: 0, labelOpacity: 1, arrowOpacity: 1 })
      this.returnTimer = setTimeout(() => this.reset(), RETURN_MS)
    },
    confirm() {
      const id = this.data.projectId
      this.acknowledged = false
      this.setData({ phase: 'submitting' })
      // The app's response owns the confirmation state, rather than the demo's timed reset.
      this.ackTimer = setTimeout(() => {
        if (!this.acknowledged && !this.data.busy && !this.data.done) this.returnHome()
      }, 600)
      if (this.data.requestReminder) this.triggerEvent('reminderintent', { id })
      const { skipMode, skipReason } = this.data
      this.triggerEvent('checkin', skipMode ? { id, skipped: true, ...(skipReason ? { skipReason } : {}) } : { id })
    },
    accessibleConfirm() {
      if (!this.available() || Date.now() < (this.ignoreTapUntil || 0) || this.promptOpen) return
      const id = this.data.projectId
      this.promptOpen = true
      wx.showModal({ title: this.data.skipMode ? '确认今天跳过？' : '确认打卡',
        content: this.data.skipMode ? '跳过也会计入当天打卡。' : '',
        confirmText: this.data.skipMode ? '跳过' : '打卡',
        success: ({ confirm }) => { if (confirm && !this.detached && this.available() && this.data.projectId === id) this.confirm() },
        complete: () => { this.promptOpen = false }
      })
    }
  }
})
