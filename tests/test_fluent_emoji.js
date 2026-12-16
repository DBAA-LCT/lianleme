// 作者：DBAA-LCT｜表情资源回归测试
const assert = require('node:assert/strict')
const test = require('node:test')
let definition
global.Component = component => { definition = component }
require('../miniprogram/components/fluent-emoji/index.js')

function emoji() {
  return { ...definition.methods,
    data: { parts: [], failed: {}, motionReady: {}, plateTint: '', stateClass: '' },
    setData(patch) { Object.assign(this.data, patch) } }
}

test('the one-shot completion pop takes precedence over the selected-card loop', () => {
  const component = emoji()
  definition.observers['celebrate, loop'].call(component, true, true)
  assert.equal(component.data.stateClass, 'emoji-confirm')
  definition.observers['celebrate, loop'].call(component, false, true)
  assert.equal(component.data.stateClass, 'emoji-loop')
  definition.observers['celebrate, loop'].call(component, false, false)
  assert.equal(component.data.stateClass, '')
})

test('a curated project icon resolves to its hosted hand-drawn artwork', () => {
  const component = emoji()
  definition.observers['value, animated, project'].call(component, '📚', false, true)
  assert.equal(component.data.parts.length, 1)
  assert.match(component.data.parts[0].src, /\/static\/miniprogram\/notion-projects\/reading\.png$/)
})
