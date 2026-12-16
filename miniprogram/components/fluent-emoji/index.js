// 作者：DBAA-LCT｜表情资源交互逻辑
const { splitEmoji } = require('../../utils/fluent-emoji')
const { projectIconSource, projectIconBackground } = require('../../utils/project-icons')

Component({
  properties: {
    value: String, animated: Boolean, lazyLoad: Boolean, project: Boolean, bare: Boolean, color: String,
    // celebrate plays once at the moment a check-in lands; loop keeps the selected card alive.
    celebrate: Boolean, loop: Boolean
  },
  data: { parts: [], failed: {}, motionReady: {}, plateTint: '', stateClass: '' },
  observers: {
    'celebrate, loop'(celebrate, loop) {
      this.setData({ stateClass: celebrate ? 'emoji-confirm' : (loop ? 'emoji-loop' : '') })
    },
    'value, animated, project'(value, animated, project) {
      const src = project && projectIconSource(value)
      const parts = src ? [{ offset: 0, text: value, src }] : splitEmoji(value || '')
      this.setData({ parts, failed: {}, motionReady: {} })
    },
    'value, project, bare'(value, project, bare) {
      this.setData({ plateTint: project && !bare && value ? projectIconBackground(value) : '' })
    }
  },
  methods: {
    motionLoaded(event) {
      const { offset, source } = event.currentTarget.dataset
      const part = this.data.parts.find(item => item.offset === offset)
      if (part && part.motion === source) this.setData({ ['motionReady.m' + offset]: true })
    },
    imageError(event) {
      const { offset, kind, source } = event.currentTarget.dataset
      const part = this.data.parts.find(item => item.offset === offset)
      if (part && part[kind] === source) this.setData({ ['failed.' + kind + offset]: true })
    }
  }
})
