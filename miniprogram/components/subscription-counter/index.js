// 作者：DBAA-LCT｜订阅计数交互逻辑
const VISIBLE_MARKS = 5

Component({
  properties: {
    value: { type: Number, value: 0 },
    grantId: { type: String, value: '' }
  },
  data: { frames: [] },
  lifetimes: {
    attached() { this.updateFrame(this.data.value, this.data.grantId) }
  },
  observers: {
    'value, grantId': function (value, grantId) {
      this.updateFrame(value, grantId)
    }
  },
  methods: {
    updateFrame(value, grantId) {
      const previous = this.data.frames[0]
      if (previous && previous.value === value && previous.grantId === grantId) return
      const animate = !!(grantId && previous && previous.grantId !== grantId && value === previous.value + 1)
      const markCount = VISIBLE_MARKS + 1
      const marks = Array.from({ length: markCount }, (_, index) => value - markCount + 1 + index)
      this.setData({ frames: [{ key: `${value}:${grantId}`, value, grantId, animate, marks }] })
    }
  }
})
