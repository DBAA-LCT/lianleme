// 作者：DBAA-LCT｜打卡音效逻辑
// A bundled, short chime. Audio is optional and must never block a check-in.
function createCheckinSound() {
  let audio = null
  const call = method => {
    try { if (audio) audio[method]() } catch (error) {}
  }
  try {
    if (typeof wx !== 'undefined' && typeof wx.createInnerAudioContext === 'function') {
      audio = wx.createInnerAudioContext()
      audio.autoplay = false
      audio.loop = false
      audio.volume = 0.5
      audio.obeyMuteSwitch = true
      audio.onError(() => {})
      audio.src = '/assets/audio/checkin-success.mp3'
    }
  } catch (error) {
    call('destroy')
    audio = null
  }
  return {
    play() { call('stop'); call('play') },
    stop() { call('stop') },
    destroy() { call('destroy'); audio = null }
  }
}

module.exports = { createCheckinSound }
