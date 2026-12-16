// 作者：DBAA-LCT｜加载动画交互逻辑
Component({
  properties: {
    size: { type: Number, value: 40 },
    color: { type: String, value: 'var(--ink, #24231F)' },
    label: { type: String, value: '加载中' },
    overlay: { type: Boolean, value: false }
  },
  methods: { stopTouch() {} }
})
