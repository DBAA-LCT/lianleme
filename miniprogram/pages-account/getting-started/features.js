// 作者：DBAA-LCT｜新手引导功能列表逻辑
const { TAB_BY_INDEX } = require('../../utils/tab-layout')
const { socialEnabled } = require('../../utils/social-mode')

const today = '/pages/spider-track-preview/index'
const social = socialEnabled()
const introductions = {
  projects: social ? '新建自己的待办，或通过 UID 加入已有待办，再为它安排合适的时段。' : '新建自己的待办，再为它安排合适的时段。',
  checkin: '做完就打卡，想记录时长就开始计时。今天做不了，也可以标记跳过。',
  steps: '演示使用示例步数，不会申请微信运动授权。正式打卡时记录的是当天截至打卡时的累计步数。',
  notes: '打卡后可以写一条随笔，记下今天的近况或这次打卡的感受。',
  schedule: '把待办放到时间轴上，看看一天怎么安排，也可以随时调整时段。',
  goals: '已有时长目标的待办，计时打卡后会更新累计进度。',
  statistics: '按待办查看坚持的趋势，或按日期回看某一天的打卡记录。',
  reminders: '给待办设一个提醒时间，在方便的时候收到打卡提醒。',
  sharing: '从今日清单挑出想分享的待办，勾选后即可发给微信好友。演示不会实际发送。',
  settings: '根据自己的使用习惯调整显示选项，比如减少界面动画。'
}
const features = [
  { id: 'projects', section: 'profile', title: '管理待办', entry: '待办管理', steps: [
    ['找到入口', '在「我的」点击高亮的「待办管理」。'],
    ['创建或加入待办', social ? '搜索「喝水」或填入示例 UID 后点「加入」，也可以点「＋ 新建待办」。' : '搜索「喝水」后点「加入」，也可以点「＋ 新建待办」。'],
    ['安排时间', '打开待办详情，点「默认时间」，选择时段并保存，再返回手册。']
  ], url: '/pages-projects/plan-manager/index', action: '打开待办管理' },
  { id: 'checkin', section: 'today', title: '打卡、计时和跳过', steps: [
    ['点打卡，或先切换到计时、跳过', '默认可以直接打卡。右上角可切换「计时」或「跳过」。'],
    ['操作打卡按钮', '普通打卡点一次；计时要再点一次结束；跳过需要滑动确认。']
  ], url: today, action: '打开今日', tab: true },
  { id: 'steps', section: 'today', title: '记录微信步数', steps: [
    ['开启记录', '点待办名进入详情，开启「记录微信步数」。可以设置每日目标，然后返回。'],
    ['完成打卡', '点打卡按钮，演示使用 6428 步。正式使用时需要授权微信运动。'],
    ['查看步数', '点步数切换估算距离。补写随笔时，步数与随笔可见范围一致。']
  ], url: '/pages-projects/plan-manager/index', action: '打开待办管理' },
  { id: 'notes', section: 'today', title: '今日随笔', steps: [
    ['打开写随笔', '点已打卡卡片左下角的「补写随笔」。'],
    ['保存随笔', '写下感受或加一张示例照片，选好可见范围后保存。步数跟随随笔一起展示。'],
    ['查看今日随笔', '查看图文、步数和可见范围。关闭抽屉后还能再次编辑。']
  ], url: today, action: '打开今日', tab: true },
  { id: 'schedule', section: 'agenda', title: '安排日程', steps: [
    ['选日期', '在「日程」点「时间轴」。这里从时间轴开始，点日期条选择今天或未来一天。'],
    ['打开时间块', '点时间轴上的「你练了么」查看安排。'],
    ['保存时间', '选择开始和结束时间，点「保存时间」。']
  ], url: '/pages/calendar-timeline/timeline', action: '打开正式时间轴' },
  { id: 'goals', section: 'today', title: '跟踪时长目标', steps: [
    ['开始计时', '点「开始计时打卡」，演示会快进 10 分钟。'],
    ['查看累计进度', '再点计时按钮完成打卡，查看下方的目标进度。']
  ], url: today, action: '打开今日', tab: true },
  { id: 'statistics', section: 'statistics', title: '查看统计', steps: [
    ['找到按待办统计', '点「按待办」查看打卡趋势。'],
    ['查看打卡趋势', '看完一周的示例打卡分布后，点「按日期」。'],
    ['按日期查看记录', '在「按日期」视图选择一天，查看打卡记录。']
  ], url: '/pages/calendar/calendar', action: '打开统计', tab: true },
  { id: 'reminders', section: 'today', title: '设置打卡提醒', steps: [
    ['找到提醒入口', '点待办卡片底部的提醒时间。'],
    ['选择提醒时间', '拖动刻度，点「完成」确认。也可试点「+1 次订阅」，演示不会申请授权。'],
    ['打开提醒', '勾选「提醒打卡」，查看示例提醒状态。']
  ], url: today, action: '打开今日', tab: true },
  { id: 'sharing', section: 'today', title: '分享今日清单', steps: [
    ['找到分享入口', '点「今日清单」右侧的分享图标。'],
    ['分享清单', '勾选待办，点「发给微信好友」。演示不会发送。']
  ], url: today, action: '打开今日', tab: true },
  { id: 'settings', section: 'profile', title: '个性化设置', entry: '设置', steps: [
    ['打开设置', '在「我的」点击高亮的「设置」。'],
    ['调整显示选项', '切换「减少动画」、统计默认视图或打卡后自动打开随笔。这里的改动仅供练习。']
  ], url: '/pages-account/settings/index', action: '打开设置' }
]
// 个人模式不展示「分享今日清单」练习，避免引导用户寻找已隐藏的入口。
const available = social ? features : features.filter(feature => feature.id !== 'sharing')
module.exports = available.map(feature => ({
  ...feature,
  introduction: introductions[feature.id],
  screen: TAB_BY_INDEX.find(tab => tab.id === feature.section).text,
  steps: feature.steps.map(([title, instruction]) => ({ title, instruction }))
}))
