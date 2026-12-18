// 作者：DBAA-LCT｜个人模式开关逻辑
const config = require('../config')

// 个人模式（SOCIAL_ENABLED=false）：待办默认私密、随笔仅自己可见，隐藏邀请与分享入口。
// 开关打开后原有公开、组队与话题入口按原逻辑直接恢复，无需改动业务代码。
function socialEnabled() {
  return config.SOCIAL_ENABLED === true
}

function defaultProjectVisibility(visibility = 'private') {
  return socialEnabled() ? visibility : 'private'
}

module.exports = { socialEnabled, defaultProjectVisibility }
