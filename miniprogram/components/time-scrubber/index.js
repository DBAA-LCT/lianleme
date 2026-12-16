// 作者：DBAA-LCT｜时间滑块交互逻辑
const { prefersReducedMotion } = require('../../utils/motion-preference')

const MINUTES_PER_DAY = 1440
const PIXELS_PER_MINUTE = 2
const RULER_HALF_WIDTH = 132
const FRAME_MS = 1000 / 60
const DIGITS = '0123456789'.split('')
const clamp = (value, min, max) => Math.min(max, Math.max(min, value))
const wrap = minutes => ((minutes % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY
const pad = value => String(value).padStart(2, '0')
const formatTime = minutes => `${pad(Math.floor(wrap(minutes) / 60))}:${pad(wrap(minutes) % 60)}`

Component({
  properties: {
    value: { type: String, value: '09:30', observer: 'syncTime' },
    viewportScale: { type: Number, value: 1 },
    disabled: { type: Boolean, observer(disabled) { if (disabled) this.resetTime(this.data.value) } }
  },
  data: { digits: DIGITS, time: '', displayTime: '', timeDigits: [], period: '', ticks: [], reduceMotion: false },
  lifetimes: {
    attached() {
      this.setData({ reduceMotion: prefersReducedMotion() })
      this.resetTime(this.data.value)
    },
    detached() { this.stopMotion() }
  },
  methods: {
    syncTime(value) {
      if (this.target === undefined || formatTime(this.target) !== value) this.resetTime(value)
    },
    resetTime(value) {
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) return
      this.stopMotion()
      this.touch = null
      const [hours, minutes] = value.split(':').map(Number)
      this.target = hours * 60 + minutes
      this.renderPosition(this.target, this.target)
    },
    stopMotion() {
      clearTimeout(this.frame)
      this.frame = null
    },
    renderPosition(position, readout) {
      this.position = position
      const ticks = []
      const span = RULER_HALF_WIDTH / PIXELS_PER_MINUTE + 10
      for (let minute = Math.ceil((position - span) / 5) * 5; minute <= position + span; minute += 5) {
        const x = (minute - position) * PIXELS_PER_MINUTE
        const emphasis = clamp(1 - (x / RULER_HALF_WIDTH) ** 2, 0, 1)
        const isHour = minute % 60 === 0
        const hour = wrap(minute) / 60
        ticks.push({ minute, x: x.toFixed(2), opacity: (0.18 + 0.82 * emphasis).toFixed(3),
          scale: (0.55 + 0.45 * emphasis).toFixed(3), kind: isHour ? 'hour' : minute % 15 === 0 ? 'quarter' : 'five',
          label: isHour ? `${hour % 12 || 12} ${hour < 12 ? 'AM' : 'PM'}` : '' })
      }
      const time = formatTime(Math.round(readout))
      const patch = { ticks }
      if (time !== this.data.time) {
        const [hour, minute] = time.split(':')
        const displayTime = `${Number(hour) % 12 || 12}:${minute}`
        const previous = this.data.timeDigits
        patch.time = time
        patch.displayTime = displayTime
        patch.period = Number(hour) < 12 ? 'AM' : 'PM'
        patch.timeDigits = displayTime.split('').map((value, index) => {
          const slot = displayTime.length - index
          const last = previous[previous.length - slot]
          const motion = last && last.value !== value ? (last.motion === 'a' ? 'b' : 'a') : last?.motion || ''
          return { value, slot, motion }
        })
      }
      this.setData(patch)
    },
    startDrag(event) {
      if (this.data.disabled || this.touch || event.touches.length !== 1) return
      this.stopMotion()
      const { identifier, clientX } = event.touches[0]
      this.touch = { identifier, x: clientX, t: Date.now(), velocity: 0 }
      this.renderPosition(this.position, this.position)
    },
    moveDrag(event) {
      const touch = this.touch
      const point = touch && event.touches.find(item => item.identifier === touch.identifier)
      if (!point) return
      const now = Date.now()
      const delta = (touch.x - point.clientX) / (PIXELS_PER_MINUTE * (this.data.viewportScale || 1))
      const elapsed = Math.max(1, now - touch.t) / FRAME_MS
      touch.velocity = (touch.velocity + delta / elapsed) * 0.5
      touch.x = point.clientX
      touch.t = now
      this.renderPosition(this.position + delta, this.position + delta)
    },
    endDrag(event) {
      const touch = this.touch
      if (!touch || !event.changedTouches.some(item => item.identifier === touch.identifier)) return
      this.touch = null
      const velocity = Date.now() - touch.t > 80 ? 0 : clamp(touch.velocity, -14, 14)
      this.settle(Math.round(this.position + 21 * velocity), velocity * 0.6)
    },
    cancelDrag() {
      if (!this.touch) return
      this.resetTime(this.data.value)
    },
    settle(target, velocity) {
      this.target = target
      this.triggerEvent('change', { value: formatTime(target) })
      if (this.data.reduceMotion) {
        this.renderPosition(wrap(target), target)
        return
      }
      let lastFrame = Date.now()
      const tick = () => {
        const now = Date.now()
        const dt = clamp((now - lastFrame) / FRAME_MS, 0, 2.5)
        lastFrame = now
        velocity += ((target - this.position) * 0.022 - velocity * 0.26) * dt
        const next = this.position + velocity * dt
        if (Math.abs(target - next) < 0.01 && Math.abs(velocity) < 0.01) {
          this.frame = null
          this.renderPosition(wrap(target), target)
          return
        }
        this.renderPosition(next, target)
        this.frame = setTimeout(tick, FRAME_MS)
      }
      this.renderPosition(this.position, target)
      this.frame = setTimeout(tick, FRAME_MS)
    },
    pickTime(event) {
      if (this.data.disabled) return
      const { value } = event.detail
      this.resetTime(value)
      this.triggerEvent('change', { value })
    }
  }
})
