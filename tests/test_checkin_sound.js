// 作者：DBAA-LCT｜打卡音效回归测试
const assert = require('node:assert/strict')
const test = require('node:test')
const { createCheckinSound } = require('../miniprogram/utils/checkin-sound')

test('the bundled chime preloads quietly, replays once per request and releases its player', () => {
  const calls = []
  let onError
  const audio = {
    onError(handler) { onError = handler },
    play() { calls.push('play') }, stop() { calls.push('stop') }, destroy() { calls.push('destroy') }
  }
  global.wx = { createInnerAudioContext: () => audio }
  try {
    const sound = createCheckinSound()
    assert.deepEqual(calls, [])
    assert.equal(audio.src, '/assets/audio/checkin-success.mp3')
    assert.equal(audio.autoplay, false)
    assert.equal(audio.loop, false)
    assert.equal(audio.obeyMuteSwitch, true)
    assert.equal(audio.volume, 0.5)
    sound.play()
    sound.play()
    sound.stop()
    assert.doesNotThrow(() => onError({ errMsg: 'unsupported audio' }))
    sound.destroy()
    sound.play()
    sound.destroy()
    assert.deepEqual(calls, ['stop', 'play', 'stop', 'play', 'stop', 'destroy'])
  } finally { delete global.wx }
})

test('missing, rejected and throwing audio APIs never interrupt check-in feedback', () => {
  for (const environment of [undefined, {},
    { createInnerAudioContext() { throw new Error('unavailable') } },
    { createInnerAudioContext() { return { onError() {}, play() { throw new Error('muted') },
      stop() { throw new Error('stopped') }, destroy() { throw new Error('destroyed') } } } }]) {
    global.wx = environment
    try {
      const sound = createCheckinSound()
      assert.doesNotThrow(() => { sound.play(); sound.stop(); sound.destroy() })
    } finally { delete global.wx }
  }
})
