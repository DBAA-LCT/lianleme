// 作者：DBAA-LCT｜运行配置逻辑
// 正式环境使用 HTTPS API 和微信登录；本地调试时可临时改为回环地址与开发登录。
// 今日、规划与其他页面共用同一后端，避免数据来源不一致。
module.exports = {
  API_BASE: 'https://good-luck-lct.icu',
  DEV_LOGIN: false,
  // 个人模式：关闭后待办默认私密、随笔仅自己可见，并隐藏组队、话题、回应与分享入口。
  // 取得企业资质后改为 true（同时打开后端 SOCIAL_ENABLED）即可恢复公开与组队能力。
  SOCIAL_ENABLED: false
}
