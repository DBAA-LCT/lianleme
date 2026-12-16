// 作者：DBAA-LCT｜微信运动回归测试
const test = require('node:test')
const assert = require('node:assert/strict')
const werun = require('../miniprogram/utils/werun')

test('step trends span month boundaries while monthly averages distinguish zero from missing', () => {
  const { habitMetrics } = require('../miniprogram/pages-history/habit-detail/habit-metrics')
  const { stepStats } = habitMetrics({ step_goal: 8000, daily_steps: {
    '2026-11-30': 9500, '2026-12-01': 0, '2026-12-03': 8000
  } }, Date.parse('2026-12-02T16:30:00Z'))
  assert.equal(stepStats.days.length, 7)
  assert.deepEqual(stepStats.days.slice(-4).map(row => row.steps), [9500, 0, null, 8000])
  assert.equal(stepStats.count, 2)
  assert.equal(stepStats.average, 4000)
  assert.equal(stepStats.best, 8000)
  assert.equal(stepStats.achieved, 1)
  assert.equal(stepStats.km, '5.60')
})

test('running defaults and explicit per-project choices', () => {
  assert.equal(werun.enabled({ emoji: '🏃🏻' }), true)
  assert.equal(werun.enabled({ emoji: '🏃', werun_enabled: false }), false)
  assert.equal(werun.enabled({ emoji: '🚶🏻' }), false)
  assert.equal(werun.enabled({ emoji: '🚶🏻', werun_enabled: true }), true)
})

test('a denied request is optional and each capture uses a new login', async () => {
  let calls = 0
  global.wx = {
    login: ({ success }) => success({ code: String(++calls) }),
    getWeRunData: ({ success, fail }) => calls === 1 ? fail() : success({ encryptedData: 'data', iv: 'iv' })
  }
  try {
    assert.equal(await werun.capture(), undefined)
    assert.deepEqual(await werun.capture(), { code: '2', encrypted: 'data', iv: 'iv' })
  } finally { delete global.wx }
})

test('reading switches units locally and resets on new steps', () => {
  let def
  global.Component = config => { def = config }
  try { require('../miniprogram/components/step-reading/index') } finally { delete global.Component }
  const view = { data: {}, setData(values) { Object.assign(this.data, values) } }
  def.properties.steps.observer.call(view, 8642)
  assert.equal(view.data.distance, '6.05')
  def.methods.toggle.call(view)
  assert.equal(view.data.showDistance, true)
  def.methods.toggle.call(view)
  assert.equal(view.data.showDistance, false)
  def.properties.steps.observer.call(view, 0)
  assert.equal(view.data.distance, '0.00')
})

test('privacy consent precedes scope authorization and capture', async () => {
  const calls = []
  global.wx = {
    getPrivacySetting: ({ success }) => success({ needAuthorization: true }),
    requirePrivacyAuthorize: ({ success }) => { calls.push('privacy'); success() },
    getSetting: ({ success }) => success({ authSetting: {} }),
    authorize: ({ scope, success }) => { calls.push(scope); success() },
    login: ({ success }) => { calls.push('login'); success({ code: 'code' }) },
    getWeRunData: ({ success }) => { calls.push('read'); success({ encryptedData: 'd', iv: 'v' }) }
  }
  try {
    assert.equal((await werun.capture()).encrypted, 'd')
    assert.deepEqual(calls, ['privacy', 'scope.werun', 'login', 'read'])
    wx.requirePrivacyAuthorize = ({ fail }) => fail({ errMsg: 'auth deny' })
    const errors = []
    assert.equal(await werun.capture(reason => errors.push(reason)), undefined)
    assert.deepEqual(errors, ['privacy'])
    assert.equal(calls.length, 4)
  } finally { delete global.wx }
})

test('denial offers settings only on confirmation and never backfills', async () => {
  const calls = []
  global.wx = {
    getSetting: ({ success }) => success({ authSetting: { 'scope.werun': false } }),
    getWeRunData: () => calls.push('read'),
    showModal: ({ success }) => success({ confirm: true }),
    openSetting: ({ success }) => { calls.push('settings'); success({ authSetting: { 'scope.werun': true } }) },
    showToast: () => calls.push('toast')
  }
  try {
    await werun.capture(reason => calls.push(reason))
    assert.deepEqual(calls, ['denied'])
    await werun.explainFailure('denied')
    assert.deepEqual(calls, ['denied', 'settings', 'toast'])
  } finally { delete global.wx }
})
