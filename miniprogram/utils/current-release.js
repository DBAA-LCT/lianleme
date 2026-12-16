// 作者：DBAA-LCT｜读取微信小程序当前版本并匹配更新日志系列
const bundled = require('./latest-release')

function currentRelease() {
  try {
    const version = wx.getAccountInfoSync().miniProgram.version?.trim()
    if (version) return { ...bundled, version, series: version.split('.').slice(0, 2).join('.') }
  } catch (_) {}
  return bundled
}

module.exports = currentRelease()
