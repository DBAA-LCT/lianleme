// 作者：DBAA-LCT｜用户头像交互逻辑
const { avatarInitial } = require('../../utils/avatar')

Component({
  properties: {
    src: String,
    name: String,
    lazyLoad: Boolean
  },
  data: { initial: '我', failed: false },
  observers: {
    src() {
      this.setData({ failed: false })
    },
    name(name) {
      this.setData({ initial: avatarInitial(name) })
    }
  },
  methods: {
    imageError(event) {
      if (event.currentTarget.dataset.src === this.data.src) this.setData({ failed: true })
    }
  }
})
