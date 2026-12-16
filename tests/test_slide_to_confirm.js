// 作者：DBAA-LCT｜滑动确认回归测试
const assert = require('node:assert/strict')
const test = require('node:test')

let definition
global.Component = component => { definition = component }
require('../miniprogram/components/slide-to-confirm/index')
delete global.Component

function slider(t) {
  const control = {
    ...definition.methods,
    data: { ...definition.data, projectId: 'habit', requestReminder: true, busy: false, done: false, disabled: false },
    travel: 200,
    events: [],
    setData(patch) { Object.assign(this.data, patch) },
    triggerEvent(name, detail) { this.events.push({ name, detail }) },
    sync(patch) {
      this.setData(patch)
      const { projectId, busy, disabled, done } = this.data
      definition.observers['projectId,busy,disabled,done'].call(this, projectId, busy, disabled, done)
    }
  }
  control.sync({})
  t.after(() => control.clearTimers())
  return control
}

const finger = (x, id = 1) => ({ identifier: id, clientX: x })
const touch = (x, id) => ({ touches: [finger(x, id)] })
const release = (x, id) => ({ touches: [], changedTouches: [finger(x, id)] })

test('the grip follows the finger and confirms at the end of a scaled preview', t => {
  const control = slider(t)
  control.sync({ viewportScale: 0.75 })
  control.createSelectorQuery = () => ({
    select() { return this },
    boundingClientRect(callback) {
      callback({ width: 192 })
      return this
    },
    exec() {}
  })
  control.measure()
  assert.equal(control.travel, 200)

  control.touchStart(touch(20))
  control.touchMove(touch(95))
  assert.equal(control.data.x, 100)
  control.touchEnd(release(170))
  assert.equal(control.events.at(-1).name, 'checkin')
})

test('a partial or cancelled slide never sends a check-in', t => {
  const control = slider(t)
  control.touchStart(touch(20))
  control.touchMove(touch(219))
  control.touchEnd(release(219))
  assert.equal(control.data.phase, 'returning')
  assert.equal(control.data.x, 0)

  control.reset()
  control.touchStart(touch(20))
  control.touchMove(touch(220))
  control.touchCancel()
  control.touchEnd(release(220))
  assert.deepEqual(control.events, [])
})

test('the end releases once and requests the reminder before the check-in', t => {
  const control = slider(t)
  control.touchStart(touch(20))
  control.touchMove(touch(220))
  assert.deepEqual(control.events, [])
  control.touchEnd(release(220))
  control.touchEnd(release(220))
  control.touchStart(touch(20))
  assert.equal(control.data.phase, 'submitting')
  assert.deepEqual(control.events, [
    { name: 'reminderintent', detail: { id: 'habit' } },
    { name: 'checkin', detail: { id: 'habit' } }
  ])
})

test('a failed request returns the grip and a successful check-in stays confirmed', t => {
  const control = slider(t)
  control.touchStart(touch(20))
  control.touchEnd(release(220))
  control.sync({ busy: true })
  control.sync({ busy: false })
  assert.equal(control.data.phase, 'returning')
  assert.equal(control.data.x, 0)

  control.reset()
  control.touchStart(touch(20))
  control.touchEnd(release(220))
  control.sync({ busy: true })
  control.sync({ busy: false, done: true })
  assert.equal(control.data.phase, 'submitting')
  assert.equal(control.available(), false)
  control.sync({ projectId: 'next', done: false })
  assert.equal(control.available(), true)
})

test('a full slide in skip mode records a skip', t => {
  const control = slider(t)
  control.sync({ skipMode: true })
  control.updateSkipReason({ detail: { value: '  ' } })
  control.touchStart(touch(20))
  control.touchEnd(release(220))
  assert.deepEqual(control.events, [
    { name: 'reminderintent', detail: { id: 'habit' } },
    { name: 'checkin', detail: { id: 'habit', skipped: true } }
  ])
})

test('a skip submits the trimmed reason and switching projects clears it', t => {
  const control = slider(t)
  control.sync({ skipMode: true })
  control.updateSkipReason({ detail: { value: '  出门了  ' } })
  control.touchStart(touch(20))
  control.touchEnd(release(220))
  assert.deepEqual(control.events.at(-1), {
    name: 'checkin', detail: { id: 'habit', skipped: true, skipReason: '出门了' }
  })
  control.sync({ projectId: 'next' })
  assert.equal(control.data.skipDraft, '')
  assert.equal(control.data.skipReason, '')
})
