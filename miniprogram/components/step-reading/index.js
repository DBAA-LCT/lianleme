// 作者：DBAA-LCT｜步数展示交互逻辑
Component({
  properties: {
    steps: { type: Number, observer(value) {
      this.setData({ distance: (value * 0.0007).toFixed(2), showDistance: false })
    } }
  },
  data: { distance: '0.00', showDistance: false },
  methods: {
    toggle() { this.setData({ showDistance: !this.data.showDistance }) }
  }
})
