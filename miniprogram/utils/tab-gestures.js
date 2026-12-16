// 作者：DBAA-LCT｜导航手势逻辑
const { TAB_ITEMS, TAB_BY_INDEX, tabAt } = require('./tab-layout')
const HOME_TAB_PATH = tabAt(0).pagePath
// 只在真正的原生页签里查找：待办统计与日期统计共用同一路由，不能按数组下标取。
const tabIndexFor = path => TAB_BY_INDEX.findIndex(item => item.pagePath === path)

function point(event, ending = false) {
  const touches = ending ? event.changedTouches : event.touches
  if (!touches || touches.length !== 1 || (event.touches && event.touches.length > 1)) return null
  const touch = touches[0]
  const x = touch.clientX == null ? touch.pageX : touch.clientX
  const y = touch.clientY == null ? touch.pageY : touch.clientY
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null
  return { x, y, id: touch.identifier, time: Number.isFinite(event.timeStamp) ? event.timeStamp : Date.now() }
}

class TouchGesture {
  constructor(event) {
    this.start = point(event)
    this.samples = this.start ? [this.start] : []
    this.axis = ''
  }
  update(event, ending = false) {
    const next = point(event, ending)
    if (!this.start || !next || next.id !== this.start.id) { this.start = null; return null }
    const dx = next.x - this.start.x
    const dy = next.y - this.start.y
    if (!this.axis && Math.max(Math.abs(dx), Math.abs(dy)) >= 8) {
      if (Math.abs(dx) > Math.abs(dy) * 1.2) this.axis = 'x'
      else if (Math.abs(dy) > Math.abs(dx) * 1.2) this.axis = 'y'
    }
    this.samples.push(next)
    while (this.samples.length > 2 && this.samples[1].time < next.time - 100) this.samples.shift()
    const first = this.samples[0]
    const velocity = next.time > first.time ? (next.x - first.x) / (next.time - first.time) : 0
    return { x: next.x, dx, dy, velocity, axis: this.axis }
  }
}

function dragPosition(x, rects) {
  if (!rects || rects.length < 2) return null
  const first = rects[0].left + rects[0].width / 2
  const step = rects[1].left + rects[1].width / 2 - first
  if (step <= 0) return null
  const value = (x - first) / step
  const last = rects.length - 1
  // Follow the finger between detents; damp small overruns at either edge.
  return value < 0 ? Math.max(-.16, value * .2) : value > last ? Math.min(last + .16, last + (value - last) * .2) : value
}

function syncPageTab(page, index) {
  // On first entry the dock can attach after Page.onShow.
  page.getTabBar?.()?.syncSelected?.(index, page.data)
}

module.exports = { TAB_ITEMS, HOME_TAB_PATH, tabAt, tabIndexFor, TouchGesture, dragPosition, syncPageTab }
