// 作者：DBAA-LCT｜打卡按钮交互逻辑
Component({
  properties: {
    projectId: { type: String, value: '' },
    label: { type: String, value: '打个卡' },
    timed: Boolean,
    done: { type: Boolean, value: false },
    skipped: { type: Boolean, value: false },
    requestReminder: { type: Boolean, value: false },
    busy: { type: Boolean, value: false },
    pending: { type: Boolean, value: false },
    finishing: { type: Boolean, value: false },
    reversing: { type: Boolean, value: false },
    compactFeedback: { type: Boolean, value: false }
  },
  methods: {
    activate() {
      if (this.data.done || this.data.busy || this.data.pending || this.data.finishing || this.data.reversing) return
      const id = this.data.projectId
      if (this.data.requestReminder) this.triggerEvent('reminderintent', { id })
      this.triggerEvent('checkin', { id })
    },
    stopTap() {}
  }
})
