// 作者：DBAA-LCT｜额度卡片交互逻辑
const omega = Math.sqrt(70)
const decay = .86 * omega
const frequency = Math.sqrt(omega * omega - decay * decay)
const neutral = [0, 0, 0]
const clamp = (value, min, max) => Math.max(min, Math.min(max, value))

function springStep(position, velocity, target, dt) {
  const displacement = position - target
  const sine = Math.sin(frequency * dt)
  const cosine = Math.cos(frequency * dt)
  const factor = Math.exp(-decay * dt)
  const amplitude = (velocity + decay * displacement) / frequency
  const wave = displacement * cosine + amplitude * sine
  return [target + factor * wave,
    factor * (frequency * (amplitude * cosine - displacement * sine) - decay * wave)]
}

Component({
  properties: {
    theme: { type: Number, value: 0 },
    reduced: { type: Boolean, observer(reduced) { if (reduced && this.position) this.resetMotion() } }
  },
  data: { active: false, offsetX: 0, offsetY: 0, lightX: 0, lightY: 0, light: 0, grainTiles: [0, 1, 2, 3, 4, 5] },
  lifetimes: {
    ready() {
      this.pageVisible = true
      this.resetMotion()
      this.intersection = this.createIntersectionObserver()
      this.intersection.relativeToViewport().observe('.gradient-quota-card', ({ intersectionRatio }) => {
        this.inViewport = intersectionRatio > 0
        this.updateVisibility()
      })
    },
    detached() {
      this.intersection?.disconnect()
      clearTimeout(this.frame)
      this.frame = null
      this.touch = null
    }
  },
  pageLifetimes: {
    show() { this.pageVisible = true; this.updateVisibility() },
    hide() { this.pageVisible = false; this.updateVisibility() }
  },
  methods: {
    updateVisibility() {
      const active = !!(this.pageVisible && this.inViewport)
      if (this.data.active === active) return
      this.setData({ active })
      if (!active) this.resetMotion()
    },
    resetMotion() {
      clearTimeout(this.frame)
      this.frame = null
      this.touch = null
      this.position = [...neutral]
      this.velocity = [...neutral]
      this.target = neutral
      this.setData({ offsetX: 0, offsetY: 0, lightX: 0, lightY: 0, light: 0 })
    },
    onTouchStart({ touches }) {
      if (this.data.reduced || !this.data.active || touches.length !== 1) return
      const touch = this.touch = { point: touches[0] }
      const query = this.createSelectorQuery()
      query.select('.gradient-quota-card').boundingClientRect()
      query.selectViewport().scrollOffset()
      query.exec(([rect, viewport]) => {
        if (this.touch !== touch || !rect?.width || !rect.height) return
        touch.rect = rect
        touch.scrollTop = viewport?.scrollTop || 0
        this.updateTarget(touch)
      })
    },
    onTouchMove({ touches }) {
      const touch = this.touch
      if (!touch) return
      const point = touches.find(item => item.identifier === touch.point.identifier)
      if (!point) return
      touch.point = point
      if (touch.rect) this.updateTarget(touch)
    },
    onTouchEnd({ type, touches = [] }) {
      if (!this.touch || (type !== 'touchcancel' && touches.some(point => point.identifier === this.touch.point.identifier))) return
      this.touch = null
      this.target = neutral
      this.scheduleMotion()
    },
    updateTarget({ point, rect, scrollTop }) {
      const x = point.clientX ?? point.pageX
      const y = point.clientY ?? (point.pageY - scrollTop)
      if (!Number.isFinite(x) || !Number.isFinite(y)) return
      this.target = [clamp(2 * (x - rect.left) / rect.width - 1, -1, 1),
        clamp(2 * (y - rect.top) / rect.height - 1, -1, 1), 1]
      this.lightSize = [rect.width / 2, rect.height / 2]
      this.scheduleMotion()
    },
    scheduleMotion() {
      if (this.frame || this.data.reduced || !this.data.active) return
      this.lastFrame = Date.now()
      this.frame = setTimeout(() => this.stepMotion(), 16)
    },
    stepMotion() {
      const now = Date.now()
      const dt = (now - this.lastFrame) / 1000
      this.lastFrame = now
      let resting = true
      this.target.forEach((target, i) => {
        const [position, velocity] = springStep(this.position[i], this.velocity[i], target, dt)
        this.position[i] = position
        this.velocity[i] = velocity
        if (Math.abs(position - target) >= .002 || Math.abs(velocity) >= .01) resting = false
      })
      if (resting) {
        this.position = [...this.target]
        this.velocity = [...neutral]
      }
      const [x, y, light] = this.position
      const [halfWidth, halfHeight] = this.lightSize || neutral
      this.setData({ offsetX: x * 14, offsetY: y * 14,
        lightX: x * halfWidth, lightY: y * halfHeight, light: clamp(light, 0, 1) })
      this.frame = resting ? null : setTimeout(() => this.stepMotion(), 16)
    }
  }
})
