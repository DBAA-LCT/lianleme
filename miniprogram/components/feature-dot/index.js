// 作者：DBAA-LCT｜新功能标记交互逻辑
const { hasFeatureDot, subscribeFeatureDots } = require('../../utils/feature-guides')

Component({
  options: { virtualHost: true },
  properties: {
    target: String,
    floating: Boolean
  },
  data: { visible: false },
  observers: {
    target() { this.refreshDot() }
  },
  lifetimes: {
    attached() {
      this.unsubscribe = subscribeFeatureDots(() => this.refreshDot())
      this.refreshDot()
    },
    detached() { this.unsubscribe?.() }
  },
  methods: {
    refreshDot() {
      const visible = hasFeatureDot(this.data.target)
      if (visible !== this.data.visible) this.setData({ visible })
    }
  }
})
