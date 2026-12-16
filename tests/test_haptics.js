// 作者：DBAA-LCT｜触觉反馈回归测试
const assert = require('node:assert/strict')
const test = require('node:test')
const { lightImpact } = require('../miniprogram/utils/haptics')

test('haptics request one light pulse and handle a device rejection without retrying', () => {
  const calls = []
  global.wx = { vibrateShort(options) { calls.push(options.type); options.fail({ errMsg: 'unsupported' }) } }
  try {
    assert.doesNotThrow(lightImpact)
    assert.deepEqual(calls, ['light'])
  } finally { delete global.wx }
})

test('missing or throwing haptic APIs never interrupt the action', () => {
  assert.doesNotThrow(lightImpact)
  global.wx = {}
  assert.doesNotThrow(lightImpact)
  global.wx = { vibrateShort() { throw new Error('unavailable') } }
  try { assert.doesNotThrow(lightImpact) } finally { delete global.wx }
})
