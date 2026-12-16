// 作者：DBAA-LCT｜版本说明交互逻辑
const { markReleaseNotesSeen } = require('../../utils/feature-guides')
const { queueStatisticsEntry } = require('../../utils/statistics-preference')
const catalog = require('./releases')
const current = require('../../utils/current-release')
const releases = [current, ...catalog.slice(1).filter(item => item.series !== current.series)]

const tabRoutes = new Map([
  ['today', '/pages/spider-track-preview/index'],
  ['schedule', '/pages/calendar-timeline/index'],
  ['statisticsDate', '/pages/calendar/calendar'],
  ['statisticsProject', '/pages/calendar/calendar']
])

Page({
  data: { releases, selected: null, selectedIndex: -1 },
  onLoad(query = {}) {
    const selectedIndex = releases.findIndex(release => release.version === query.version)
    if (selectedIndex < 0) return
    this.setData({ selected: releases[selectedIndex], selectedIndex })
    wx.setNavigationBarTitle({ title: '版本更新详情' })
  },
  onReady() {
    markReleaseNotesSeen()
  },
  openModule(event) {
    const { target } = event.currentTarget.dataset
    const tab = tabRoutes.get(target)
    if (target === 'statisticsDate' || target === 'statisticsProject') {
      const cancelEntry = queueStatisticsEntry(target === 'statisticsProject' ? 'project' : 'date', Date.now() + 3000)
      return wx.switchTab({ url: tab, fail: cancelEntry })
    }
    if (tab) return wx.switchTab({ url: tab })
    if (target === 'guide') return wx.navigateTo({ url: '/pages-account/getting-started/index' })
    if (target === 'projects') return wx.navigateTo({ url: '/pages-projects/plan-manager/index' })
    if (target === 'subscriptions') return wx.navigateTo({ url: '/pages-account/subscriptions/index' })
  },
  copyLink(event) {
    const { url } = event.currentTarget.dataset
    wx.showModal({
      title: '打开网页链接',
      content: '复制链接后，可在浏览器中打开。',
      confirmText: '复制链接',
      success({ confirm }) {
        if (confirm) wx.setClipboardData({ data: url })
      }
    })
  }
})
