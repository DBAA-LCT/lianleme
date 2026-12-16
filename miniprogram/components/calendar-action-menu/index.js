// 作者：DBAA-LCT｜日历操作菜单交互逻辑
const { prefersReducedMotion } = require('../../utils/motion-preference')

// The local LeiBox SVG sprite stores each frame of the metaball transition.
const frameCount = 32
const spriteColumns = 8
const frameWidth = 232
const frameHeight = 72
const motionDuration = 240

Component({
  properties: {
    date: String,
    minDate: String,
    maxDate: String,
    canCreate: Boolean,
    open: { type: Boolean, observer(open) { this.animate(open) } }
  },
  data: { progress: 0, frameX: 0, frameY: 0 },
  lifetimes: {
    detached() { clearTimeout(this.motionTimer) }
  },
  methods: {
    toggle() { this.triggerEvent('toggle') },
    keepOpen() {},
    setMotionFrame(value) {
      const frame = Math.round(value * frameCount)
      if (this.data.progress === frame / frameCount) return
      this.setData({
        progress: frame / frameCount,
        frameX: -(frame % spriteColumns) * frameWidth,
        frameY: -Math.floor(frame / spriteColumns) * frameHeight
      })
    },
    animate(open) {
      clearTimeout(this.motionTimer)
      const start = this.data.progress
      const target = Number(open)
      if (prefersReducedMotion()) return this.setMotionFrame(target)
      const started = Date.now()
      const duration = motionDuration * Math.abs(target - start)
      const step = () => {
        const elapsed = duration ? Math.min(1, (Date.now() - started) / duration) : 1
        const eased = elapsed * elapsed * (3 - 2 * elapsed)
        this.setMotionFrame(start + (target - start) * eased)
        if (elapsed < 1) this.motionTimer = setTimeout(step, 16)
      }
      step()
    },
    today() {
      if (this.data.open) this.triggerEvent('today')
    },
    create() {
      if (this.data.open && this.data.canCreate) this.triggerEvent('create')
    },
    pickDate(event) {
      this.triggerEvent('pickdate', { value: event.detail.value })
    }
  }
})
