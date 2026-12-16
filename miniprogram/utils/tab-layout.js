// 作者：DBAA-LCT｜导航排序逻辑
// 微信原生 tabBar 最多 5 个页面，所以 `tabIndex` 是条目在 app.json tabBar.list
// 里的槽位，与下面的菜单顺序解耦：两个统计视图共用一个原生页签，靠入口区分初始视图。
const TAB_ITEMS = [
  { id: 'today', pagePath: '/pages/spider-track-preview/index', text: '今日', icon: 'today-tab', tabIndex: 0 },
  { id: 'agenda', pagePath: '/pages/calendar-timeline/index', text: '日程', icon: 'calendar', tabIndex: 1 },
  { id: 'statistics', pagePath: '/pages/calendar/calendar', text: '统计', icon: 'statistics', tabIndex: 2 },
  { id: 'profile', pagePath: '/pages/profile/profile', text: '我的', icon: 'profile', tabIndex: 3 },
  { id: 'projectStatistics', pagePath: '/pages/calendar/calendar', text: '待办统计', icon: 'plan-tab', statisticsEntry: 'project' }
]
const itemsById = new Map(TAB_ITEMS.map(item => [item.id, item]))
const TAB_BY_INDEX = TAB_ITEMS.filter(item => Number.isInteger(item.tabIndex)).sort((a, b) => a.tabIndex - b.tabIndex)
const tabAt = index => TAB_BY_INDEX[index]
const defaultOrder = ['today', 'agenda', 'statistics', 'projectStatistics', 'profile']
const storageKey = 'display:tab-layout'

function readTabLayout() {
  let saved
  try { saved = wx.getStorageSync(storageKey) }
  catch (_) {}
  const order = Array.isArray(saved?.order) ? saved.order.filter(id => itemsById.has(id)) : []
  const normalized = [...new Set([...order, ...defaultOrder])]
  const dockIds = Array.isArray(saved?.dockIds)
    ? [...new Set(saved.dockIds.map(id => id === 'circal' ? 'agenda' : id)
      .filter(id => itemsById.has(id)).map(id => id === 'projectStatistics' ? 'statistics' : id))].slice(0, 5)
    : normalized.filter(id => id !== 'projectStatistics').slice(0, 5)
  for (const id of normalized) {
    if (dockTabs(visibleTabs({ order: normalized, dockIds })).length >= 2) break
    if (!dockIds.includes(id)) dockIds.push(id)
  }
  return { order: normalized, dockIds, expandMode: saved?.expandMode === 'swipe' ? 'swipe' : 'button' }
}

function saveTabLayout(layout) {
  wx.setStorageSync(storageKey, layout)
}

function visibleTabs(layout) {
  return layout.order.map(id => id === 'statistics'
    ? { ...itemsById.get(id), text: '日期统计', dockEnabled: layout.dockIds?.includes(id) }
    : { ...itemsById.get(id), dockEnabled: layout.dockIds?.includes(id) })
}

function dockTabs(tabs) {
  const statistics = itemsById.get('statistics')
  const enabled = tabs.some(item => typeof item.dockEnabled === 'boolean')
    ? tabs.filter(item => item.dockEnabled) : tabs
  const combined = enabled.map(item => item.id === 'projectStatistics' || item.id === 'statistics' ? statistics : item)
  return [...new Set(combined)].slice(0, 5)
}

function moveTab(layout, id, delta) {
  const ids = [...layout.order]
  const index = ids.indexOf(id)
  const destination = index + delta
  if (index < 0 || !Number.isInteger(delta) || delta === 0 || destination < 0 || destination >= ids.length) return layout
  ids.splice(index, 1)
  ids.splice(destination, 0, id)
  return { ...layout, order: ids }
}

module.exports = { TAB_ITEMS, TAB_BY_INDEX, tabAt, readTabLayout, saveTabLayout, visibleTabs, dockTabs, moveTab }
