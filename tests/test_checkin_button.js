// 作者：DBAA-LCT｜打卡按钮回归测试
const assert = require('node:assert/strict')
const test = require('node:test')
let definition
global.Component = component => { definition = component }
require('../miniprogram/components/checkin-button/index.js')

function button(data = {}) {
  return { ...definition.methods, data: { projectId: 'project-a', ...data }, events: [],
    triggerEvent(name, detail) { this.events.push({ name, detail }) } }
}

test('one tap requests reminder permission before emitting check-in', () => {
  const component = button({ requestReminder: true })
  component.activate()
  assert.deepEqual(component.events, [
    { name: 'reminderintent', detail: { id: 'project-a' } },
    { name: 'checkin', detail: { id: 'project-a' } }
  ])
})

test('a completed check-in button emits no action', () => {
  const component = button({ done: true, requestReminder: true })
  component.activate()
  assert.deepEqual(component.events, [])
})

test('busy, pending and celebrating buttons ignore taps', () => {
  for (const state of ['busy', 'pending', 'finishing', 'reversing']) {
    const component = button({ [state]: true })
    component.activate()
    assert.deepEqual(component.events, [])
  }
})
