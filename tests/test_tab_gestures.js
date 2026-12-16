// 作者：DBAA-LCT｜导航手势回归测试
const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const { resolve } = require('node:path')
const test = require('node:test')
const { TAB_ITEMS, TouchGesture, dragPosition, syncPageTab } = require('../miniprogram/utils/tab-gestures')

function touch(x, y) {
  return { identifier: 1, clientX: x, clientY: y }
}

test('a vertical drag on the dock stays vertical and a second finger cancels it', () => {
  const gesture = new TouchGesture({ touches: [touch(200, 200)] })
  assert.equal(gesture.update({ touches: [touch(198, 240)] }).axis, 'y')
  assert.equal(gesture.update({ touches: [], changedTouches: [touch(70, 250)] }, true).axis, 'y')
  assert.equal(gesture.update({ touches: [touch(195, 240), touch(160, 240)] }), null)
})

test('tab slider follows the finger inside its detents and damps overruns', () => {
  const rects = [0, 1, 2].map(index => ({ left: 20 + index * 100, width: 100 }))
  assert.equal(dragPosition(195, rects), 1.25)
  assert.equal(dragPosition(70, rects), 0)
  assert.equal(dragPosition(270, rects), 2)
  assert.ok(dragPosition(10, rects) > -.6)
  assert.ok(dragPosition(330, rects) < 2.6)
  assert.equal(dragPosition(100, []), null)
})

test('each tab page can scroll horizontally without binding a page-level tab swipe', () => {
  for (const { pagePath } of TAB_ITEMS) {
    const path = resolve(__dirname, '..', 'miniprogram', '.' + pagePath)
    assert.doesNotMatch(readFileSync(path + '.wxml', 'utf8'), /onPageTouch(Start|Move|End|Cancel)/)
    assert.doesNotMatch(readFileSync(path + '.js', 'utf8'), /pageSwipeHandlers/)
  }
})

test('page readiness still syncs the dock when it attaches late', () => {
  const selections = []
  syncPageTab({}, 1)
  syncPageTab({ getTabBar: () => ({ syncSelected: index => selections.push(index) }) }, 1)
  assert.deepEqual(selections, [1])
})
