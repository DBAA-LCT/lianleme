// 作者：DBAA-LCT｜跳过原因逻辑
function defaultSkipReason(title = '') {
  const name = title.replace(/了么$/, '')
  return name ? '没' + name : '今天跳过'
}

module.exports = { defaultSkipReason }
