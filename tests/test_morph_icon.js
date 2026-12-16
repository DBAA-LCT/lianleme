// 作者：DBAA-LCT｜变形图标回归测试
const assert = require('node:assert/strict')
const test = require('node:test')
let definition
global.Component = component => { definition = component }
require('../miniprogram/components/morph-icon/index.js')

function icon() {
  const component = { ...definition.methods, data: { name: 'home', active: false, frame: 0 },
    setData(patch) { Object.assign(this.data, patch) } }
  definition.lifetimes.attached.call(component)
  return component
}

test('destination icon synchronization snaps to the active frame without starting a tween', () => {
  const component = icon()
  definition.observers['name,active,animate'].call(component, 'home', true, false)
  assert.equal(component.data.frame, 11)
  assert.equal(component.frameTimer, null)
})

test('a tap still animates, while a later silent sync stops any pending icon frames', t => {
  t.mock.timers.enable({ apis: ['setInterval'] })
  const component = icon()
  try {
    definition.observers['name,active,animate'].call(component, 'home', true, true)
    t.mock.timers.tick(40)
    assert.equal(component.data.frame, 2)
    definition.observers['name,active,animate'].call(component, 'home', false, false)
    t.mock.timers.tick(500)
    assert.equal(component.data.frame, 0)
    assert.equal(component.frameTimer, null)
  } finally { t.mock.timers.reset() }
})
