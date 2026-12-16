// 作者：DBAA-LCT｜新手引导交互逻辑
const features = require('./features')
const guideVersion = require('../../utils/release-notes-version')

const guideSections = [
  { id: 'today', title: '今日与打卡', icon: 'today-tab', summary: '打卡、步数、随笔、目标、提醒与分享' },
  { id: 'agenda', title: '日程安排', icon: 'calendar', summary: '选择日期与调整时段' },
  { id: 'statistics', title: '打卡统计', icon: 'statistics', summary: '按日期或待办查看记录' },
  { id: 'profile', title: '待办与个人设置', icon: 'profile', summary: '管理待办与个性化设置' }
].map(section => ({
  ...section,
  lessons: features.filter(feature => feature.section === section.id).map(({ id, title }) => ({ id, title }))
}))

Page({
  data: { guideVersion, guideSections, expandedSection: '' },
  onLoad(query = {}) {
    if (features.some(feature => feature.id === query.feature)) {
      wx.redirectTo({ url: '/pages-account/getting-started/demo?feature=' + query.feature })
    }
  },
  toggleGuideSection(event) {
    const { id } = event.currentTarget.dataset
    this.setData({ expandedSection: this.data.expandedSection === id ? '' : id })
  }
})
