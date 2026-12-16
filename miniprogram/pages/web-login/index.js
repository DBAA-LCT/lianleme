// 作者：DBAA-LCT｜扫码仅登记，须本人确认后电脑才能登录
const { decideLogin } = require('../../api/web-login')
const { withSeasonalTheme } = require('../../utils/seasonal-theme')

const COPY = {
  checking: { title: '电脑登录确认', lead: '正在检查这台电脑发来的登录请求。' },
  ready: { title: '确认在这台电脑登录？', lead: '用手机确认后，电脑会进入你的「你练了么」。' },
  done: { title: '已确认登录', lead: '请回到电脑上继续。' },
  cancelled: { title: '已取消登录', lead: '这台电脑不会登录，现在可以关闭页面。' },
  error: { title: '无法确认登录', lead: '登录请求没有完成，可以回到首页重新扫码。' },
  invalid: { title: '需要小程序码', lead: '请打开电脑端网页，用微信扫描页面上的小程序码。' }
}

Page(
  withSeasonalTheme({
    data: {
      phase: 'checking',
      busy: false,
      message: '正在检查登录请求…',
      feedback: '',
      ...COPY.checking
    },
    async onLoad(options) {
      this.scene = options.scene
      if (!/^[a-f0-9]{32}$/.test(this.scene)) {
        this.setData({
          ...COPY.invalid,
          phase: 'invalid',
          message: '没有识别到登录请求，请重新扫描电脑上的小程序码'
        })
        return
      }
      try {
        await getApp().ensureLogin()
        await this.submit('scan')
        this.setData({ ...COPY.ready, phase: 'ready' })
      } catch (error) {
        this.setData({
          ...COPY.error,
          phase: 'error',
          message: error.message || '暂时无法确认登录，请稍后重试'
        })
      }
    },
    submit(action) {
      return decideLogin(this.scene, action)
    },
    async decide(event) {
      if (this.data.phase !== 'ready' || this.data.busy) return
      this.setData({ busy: true, feedback: '' })
      const action = event.currentTarget.dataset.action
      try {
        await this.submit(action)
        if (action === 'confirm') {
          this.setData({ ...COPY.done, phase: 'done', message: '已确认，请返回电脑查看' })
        } else {
          this.setData({ ...COPY.cancelled, phase: 'cancelled', message: '已取消登录' })
        }
      } catch (error) {
        if ([409, 410].includes(error.statusCode)) {
          this.setData({
            ...COPY.error,
            phase: 'error',
            message: error.message || '登录请求已失效，请重新扫码'
          })
        } else {
          this.setData({ feedback: error.message || '操作没有成功，请重试' })
        }
      } finally {
        this.setData({ busy: false })
      }
    },
    back() {
      wx.reLaunch({ url: '/pages/spider-track-preview/index' })
    }
  })
)
