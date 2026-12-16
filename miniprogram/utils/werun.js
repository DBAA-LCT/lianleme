// 作者：DBAA-LCT｜微信运动逻辑
function enabled(project) {
  return project.werun_enabled ?? /^🏃/.test(project.emoji || '')
}

const messages = {
  privacy: '未完成隐私授权，可在待办设置中重新授权',
  denied: '请在设置中开启微信运动权限',
  permission: '小程序暂无微信运动接口权限',
  unsupported: '当前微信版本不支持读取步数',
  simulator: '模拟器未获取到步数，请用真机验证',
  login: '微信登录失败，请稍后再试',
  session: '微信会话校验失败，请稍后再试',
  account: '微信账号不匹配，请重新登录',
  decrypt: '步数解密失败，请下次打卡时重试',
  watermark: '步数来源或时间校验失败',
  missing: '微信运动暂无今天的步数',
  read: '读取失败，请检查微信运动是否开启',
  server: '服务端未返回步数'
}

function call(name, options = {}) {
  return new Promise((success, fail) => wx[name]({ ...options, success, fail }))
}

function diagnose(stage, error) {
  const msg = String(error?.errMsg || '')
  let reason = stage
  if (stage === 'privacy' || /privacy|隐私/i.test(msg)) reason = 'privacy'
  else if (/no permission|not permitted|not authorized to use|接口权限/i.test(msg)) reason = 'permission'
  else if (/auth deny|auth denied|user deny|user cancel/i.test(msg)) reason = 'denied'
  else if (stage === 'read' && wx.getDeviceInfo?.().platform === 'devtools') reason = 'simulator'
  // Never log the login code, encrypted data, IV or step count.
  console.warn('[WeRun]', stage, reason, error?.errno ?? error?.errCode ?? '')
  return reason
}

async function authorize(retry = false) {
  let stage = 'privacy'
  try {
    if (wx.getPrivacySetting && (await call('getPrivacySetting')).needAuthorization) {
      await call('requirePrivacyAuthorize')
    }
    stage = 'read'
    if (!wx.getWeRunData) return 'unsupported'
    if (!wx.getSetting) return
    const scope = 'scope.werun'
    const { authSetting } = await call('getSetting')
    if (authSetting[scope] === false) {
      if (!retry || !(await call('openSetting')).authSetting[scope]) return 'denied'
    } else if (!authSetting[scope]) {
      await call('authorize', { scope })
    }
  } catch (error) {
    return diagnose(stage, error)
  }
}

async function capture(onFailure = () => {}) {
  let stage = 'login'
  try {
    const reason = await authorize()
    if (reason) { onFailure(reason); return }
    const { code } = await call('login', { timeout: 5000 })
    if (!code) { onFailure('login'); return }
    stage = 'read'
    const { encryptedData, iv } = await call('getWeRunData')
    if (encryptedData && iv) return { code, encrypted: encryptedData, iv }
    onFailure(diagnose(stage))
  } catch (error) {
    onFailure(diagnose(stage, error))
  }
}

async function retryAuthorization() {
  const reason = await authorize(true)
  wx.showToast({ title: reason ? messages[reason] : '已授权，下次打卡时记录步数', icon: 'none' })
}

async function explainFailure(reason) {
  console.warn('[WeRun] checkin', reason)
  const retry = reason === 'denied' || reason === 'privacy'
  try {
    const result = await call('showModal', {
      title: '已打卡，未记录步数',
      content: messages[reason] || messages.server,
      showCancel: retry, cancelText: '暂不', confirmText: retry ? '去授权' : '知道了'
    })
    if (retry && result.confirm) await retryAuthorization()
  } catch {
    wx.showToast({ title: '已打卡，未记录步数', icon: 'none' })
  }
}

module.exports = { enabled, capture, retryAuthorization, explainFailure }
