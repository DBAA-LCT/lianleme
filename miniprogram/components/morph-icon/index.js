// 作者：DBAA-LCT｜变形图标交互逻辑
const lastFrame = 11

Component({
  properties: {
    name: { type: String, value: 'home' },
    active: { type: Boolean, value: false },
    animate: { type: Boolean, value: true },
    size: { type: Number, value: 48 }
  },
  data: { frame: 0 },
  lifetimes: {
    attached() {
      this.iconName = this.data.name
      this.frame = this.data.active ? lastFrame : 0
      this.readyToMorph = true
      this.setData({ frame: this.frame })
    },
    detached() { if (this.frameTimer) clearInterval(this.frameTimer) }
  },
  observers: {
    'name,active,animate'(name, active, animate) {
      if (!this.readyToMorph) return
      const target = active ? lastFrame : 0
      if (name !== this.iconName || !animate) {
        this.iconName = name
        this.frame = target
        if (this.frameTimer) clearInterval(this.frameTimer)
        this.frameTimer = null
        this.setData({ frame: target })
      } else if (target !== this.frame) this.animateTo(target)
    }
  },
  methods: {
    animateTo(target) {
      if (this.frameTimer) clearInterval(this.frameTimer)
      this.frameTimer = setInterval(() => {
        this.frame += target > this.frame ? 1 : -1
        this.setData({ frame: this.frame })
        if (this.frame === target) {
          clearInterval(this.frameTimer)
          this.frameTimer = null
        }
      }, 20)
    }
  }
})
