// 作者：DBAA-LCT｜今日页主题切换与动画清理
const { setChristmasThemeEnabled } = require('../../utils/seasonal-theme')
const { christmasStyle } = require('../../themes/christmas')
const { prefersReducedMotion } = require('../../utils/motion-preference')

const themeRevealDuration = 520
const christmasGreetingDuration = 3200
module.exports = {
  toggleChristmasTheme() {
    if (!this.data.christmasThemeAvailable || this.data.themeTransition) return
    const christmasSeason = !this.data.christmasSeason
    try {
      setChristmasThemeEnabled(christmasSeason)
    } catch (_) {
      wx.showToast({ title: '主题未切换，请重试', icon: 'none' })
      return
    }
    if (!christmasSeason) this.hideChristmasGreeting()
    if (!this.visible || this.data.reduceMotion || prefersReducedMotion()) {
      this.refreshSeasonalTheme()
      if (christmasSeason) this.showChristmasGreeting()
      return
    }
    this.setData(
      {
        themeTransition: {
          christmasSeason,
          seasonalPageStyle: christmasSeason ? christmasStyle : '',
          scrollTop: this.queueScrollTop || 0,
          duration: themeRevealDuration
        }
      },
      () => {
        if (!this.visible || !this.data.themeTransition) return
        this.themeRevealTimer = setTimeout(
          () => this.finishThemeTransition(),
          themeRevealDuration + 120
        )
        this.themeRevealTimer?.unref?.()
      }
    )
  },
  trackQueueScroll(event) {
    if (event.currentTarget.dataset.themeLayer === 'live')
      this.queueScrollTop = event.detail.scrollTop
  },
  onThemeRevealEnd(event) {
    if (event.target.id === 'today-theme-reveal') this.finishThemeTransition()
  },
  finishThemeTransition() {
    if (!this.data.themeTransition) return
    this.refreshSeasonalTheme()
    this.clearThemeTransition()
    if (this.data.christmasSeason) this.showChristmasGreeting()
  },
  showChristmasGreeting() {
    if (!this.visible || !this.data.christmasSeason) return
    const { globalData } = getApp()
    if (globalData) globalData.christmasGreetingShown = true
    clearTimeout(this.christmasGreetingTimer)
    this.setData({ christmasGreetingOpen: true })
    this.christmasGreetingTimer = setTimeout(
      () => this.hideChristmasGreeting(),
      christmasGreetingDuration
    )
    this.christmasGreetingTimer?.unref?.()
  },
  hideChristmasGreeting() {
    clearTimeout(this.christmasGreetingTimer)
    if (this.data.christmasGreetingOpen) this.setData({ christmasGreetingOpen: false })
  },
  clearThemeTransition() {
    clearTimeout(this.themeRevealTimer)
    if (this.data.themeTransition) this.setData({ themeTransition: null })
  }
}
